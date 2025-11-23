import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import { Construct } from 'constructs';

export class IdpStack112320251827 extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const suffix = '112320251827';

    // S3 bucket for document storage
    const documentBucket = new s3.Bucket(this, `DocumentBucket${suffix}`, {
      bucketName: `idp-documents-${suffix}`,
      cors: [{
        allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.POST, s3.HttpMethods.PUT],
        allowedOrigins: ['*'],
        allowedHeaders: ['*'],
        exposedHeaders: ['ETag']
      }],
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    // DynamoDB table for processing results
    const processingTable = new dynamodb.Table(this, `ProcessingTable${suffix}`, {
      tableName: `idp-processing-${suffix}`,
      partitionKey: { name: 'documentId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PROVISIONED,
      readCapacity: 5,
      writeCapacity: 5,
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    // Enable auto scaling
    processingTable.autoScaleReadCapacity({
      minCapacity: 1,
      maxCapacity: 10
    });
    processingTable.autoScaleWriteCapacity({
      minCapacity: 1,
      maxCapacity: 10
    });

    // IAM role for Lambda functions
    const lambdaRole = new iam.Role(this, `LambdaRole${suffix}`, {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole')
      ],
      inlinePolicies: {
        TextractPolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['textract:AnalyzeDocument'],
              resources: ['*']
            })
          ]
        }),
        BedrockPolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['bedrock:InvokeModel'],
              resources: [
                `arn:aws:bedrock:*:*:inference-profile/global.anthropic.claude-sonnet-4-20250514-v1:0`,
                `arn:aws:bedrock:*::foundation-model/anthropic.claude-sonnet-4-20250514-v1:0`
              ]
            })
          ]
        }),
        S3Policy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['s3:GetObject', 's3:PutObject'],
              resources: [documentBucket.bucketArn + '/*']
            })
          ]
        }),
        DynamoDBPolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['dynamodb:PutItem', 'dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:Scan'],
              resources: [processingTable.tableArn]
            })
          ]
        }),
        LambdaInvokePolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['lambda:InvokeFunction'],
              resources: [`arn:aws:lambda:*:*:function:idp-*-${suffix}`]
            })
          ]
        })
      }
    });

    // OCR Processing Lambda with pipeline orchestration
    const ocrFunction = new lambda.Function(this, `OcrFunction${suffix}`, {
      functionName: `idp-ocr-${suffix}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
const { TextractClient, AnalyzeDocumentCommand } = require('@aws-sdk/client-textract');
const { DynamoDBClient, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');
const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');

const textract = new TextractClient({});
const dynamodb = new DynamoDBClient({});
const lambdaClient = new LambdaClient({});

exports.handler = async (event) => {
  console.log('OCR Event:', JSON.stringify(event, null, 2));
  
  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const key = decodeURIComponent(record.s3.object.key.replace(/\\+/g, ' '));
    const documentId = key.split('/').pop().split('.')[0];
    
    try {
      const params = {
        Document: {
          S3Object: {
            Bucket: bucket,
            Name: key
          }
        },
        FeatureTypes: ['FORMS', 'TABLES']
      };
      
      const result = await textract.send(new AnalyzeDocumentCommand(params));
      
      // Extract key-value pairs
      const extractedData = {};
      const keyMap = {};
      const valueMap = {};
      
      // Build maps for keys and values
      result.Blocks.forEach(block => {
        if (block.BlockType === 'KEY_VALUE_SET') {
          if (block.EntityTypes && block.EntityTypes.includes('KEY')) {
            keyMap[block.Id] = block;
          } else if (block.EntityTypes && block.EntityTypes.includes('VALUE')) {
            valueMap[block.Id] = block;
          }
        }
      });
      
      // Match keys with values
      Object.values(keyMap).forEach(keyBlock => {
        if (keyBlock.Relationships) {
          const valueRelation = keyBlock.Relationships.find(r => r.Type === 'VALUE');
          if (valueRelation && valueRelation.Ids) {
            const valueId = valueRelation.Ids[0];
            const valueBlock = valueMap[valueId];
            
            const keyText = getBlockText(keyBlock, result.Blocks);
            const valueText = getBlockText(valueBlock, result.Blocks);
            
            if (keyText && valueText) {
              extractedData[keyText] = valueText;
            }
          }
        }
      });
      
      // Also extract all text
      const allText = result.Blocks
        .filter(block => block.BlockType === 'LINE')
        .map(block => block.Text)
        .join(' ');
      
      extractedData['_fullText'] = allText;
      
      // Update DynamoDB
      await dynamodb.send(new UpdateItemCommand({
        TableName: '${processingTable.tableName}',
        Key: { documentId: { S: documentId } },
        UpdateExpression: 'SET extractedData = :data, processingStatus = :status, lastUpdated = :updated',
        ExpressionAttributeValues: {
          ':data': { S: JSON.stringify(extractedData) },
          ':status': { S: 'CLASSIFICATION' },
          ':updated': { N: Date.now().toString() }
        }
      }));
      
      console.log('OCR completed for:', documentId);
      
      // Trigger classification
      await lambdaClient.send(new InvokeCommand({
        FunctionName: 'idp-classification-${suffix}',
        InvocationType: 'Event',
        Payload: JSON.stringify({ documentId })
      }));
      
    } catch (error) {
      console.error('OCR Error:', error);
      await dynamodb.send(new UpdateItemCommand({
        TableName: '${processingTable.tableName}',
        Key: { documentId: { S: documentId } },
        UpdateExpression: 'SET processingStatus = :status, errorMessage = :error, lastUpdated = :updated',
        ExpressionAttributeValues: {
          ':status': { S: 'FAILED' },
          ':error': { S: error.message },
          ':updated': { N: Date.now().toString() }
        }
      }));
    }
  }
};

function getBlockText(block, allBlocks) {
  if (!block || !block.Relationships) return '';
  
  const childRelation = block.Relationships.find(r => r.Type === 'CHILD');
  if (!childRelation || !childRelation.Ids) return '';
  
  return childRelation.Ids
    .map(id => allBlocks.find(b => b.Id === id))
    .filter(b => b && b.BlockType === 'WORD')
    .map(b => b.Text)
    .join(' ');
}
      `),
      role: lambdaRole,
      timeout: cdk.Duration.minutes(5),
      environment: {
        TABLE_NAME: processingTable.tableName
      }
    });
    // Classification Lambda
    const classificationFunction = new lambda.Function(this, `ClassificationFunction${suffix}`, {
      functionName: `idp-classification-${suffix}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
const { DynamoDBClient, GetItemCommand, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');
const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');

const bedrock = new BedrockRuntimeClient({});
const dynamodb = new DynamoDBClient({});
const lambdaClient = new LambdaClient({});

const categories = [
  'Dietary Supplement', 'Stationery', 'Kitchen Supplies', 'Medicine', 
  'Driver License', 'Invoice', 'W2', 'Other'
];

exports.handler = async (event) => {
  console.log('Classification Event:', JSON.stringify(event, null, 2));
  
  const documentId = event.documentId;
  
  try {
    // Get extracted data from DynamoDB
    const result = await dynamodb.send(new GetItemCommand({
      TableName: '${processingTable.tableName}',
      Key: { documentId: { S: documentId } }
    }));
    
    if (!result.Item) {
      throw new Error('Document not found');
    }
    
    const extractedData = JSON.parse(result.Item.extractedData.S);
    const fullText = extractedData._fullText || '';
    
    // Classify using Bedrock
    const prompt = \`Analyze the following document text and classify it into one of these categories: \${categories.join(', ')}.
    
Document text: \${fullText}

Respond with only the category name, nothing else.\`;

    const response = await bedrock.send(new InvokeModelCommand({
      modelId: 'global.anthropic.claude-sonnet-4-20250514-v1:0',
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 50,
        messages: [{
          role: 'user',
          content: prompt
        }]
      })
    }));
    
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    let classification = responseBody.content[0].text.trim();
    
    // Validate classification
    if (!categories.includes(classification)) {
      classification = 'Other';
    }
    
    // Update DynamoDB
    await dynamodb.send(new UpdateItemCommand({
      TableName: '${processingTable.tableName}',
      Key: { documentId: { S: documentId } },
      UpdateExpression: 'SET classification = :classification, processingStatus = :status, lastUpdated = :updated',
      ExpressionAttributeValues: {
        ':classification': { S: classification },
        ':status': { S: 'SUMMARIZATION' },
        ':updated': { N: Date.now().toString() }
      }
    }));
    
    console.log('Classification completed for:', documentId, 'Category:', classification);
    
    // Trigger summarization
    await lambdaClient.send(new InvokeCommand({
      FunctionName: 'idp-summarization-${suffix}',
      InvocationType: 'Event',
      Payload: JSON.stringify({ documentId })
    }));
    
    return { documentId, classification };
    
  } catch (error) {
    console.error('Classification Error:', error);
    await dynamodb.send(new UpdateItemCommand({
      TableName: '${processingTable.tableName}',
      Key: { documentId: { S: documentId } },
      UpdateExpression: 'SET classification = :classification, processingStatus = :status, errorMessage = :error, lastUpdated = :updated',
      ExpressionAttributeValues: {
        ':classification': { S: 'Other' },
        ':status': { S: 'SUMMARIZATION' },
        ':error': { S: error.message },
        ':updated': { N: Date.now().toString() }
      }
    }));
    
    // Still trigger summarization even if classification fails
    await lambdaClient.send(new InvokeCommand({
      FunctionName: 'idp-summarization-${suffix}',
      InvocationType: 'Event',
      Payload: JSON.stringify({ documentId })
    }));
    
    return { documentId, classification: 'Other' };
  }
};
      `),
      role: lambdaRole,
      timeout: cdk.Duration.minutes(5),
      environment: {
        TABLE_NAME: processingTable.tableName
      }
    });

    // Summarization Lambda
    const summarizationFunction = new lambda.Function(this, `SummarizationFunction${suffix}`, {
      functionName: `idp-summarization-${suffix}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
const { DynamoDBClient, GetItemCommand, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');

const bedrock = new BedrockRuntimeClient({});
const dynamodb = new DynamoDBClient({});

exports.handler = async (event) => {
  console.log('Summarization Event:', JSON.stringify(event, null, 2));
  
  const documentId = event.documentId;
  
  try {
    // Get extracted data from DynamoDB
    const result = await dynamodb.send(new GetItemCommand({
      TableName: '${processingTable.tableName}',
      Key: { documentId: { S: documentId } }
    }));
    
    if (!result.Item) {
      throw new Error('Document not found');
    }
    
    const extractedData = JSON.parse(result.Item.extractedData.S);
    const fullText = extractedData._fullText || '';
    const classification = result.Item.classification?.S || 'Other';
    
    // Generate summary using Bedrock
    const prompt = \`Summarize the following \${classification} document in 2-3 sentences, highlighting the key information:

Document text: \${fullText}

Provide a concise summary:\`;

    const response = await bedrock.send(new InvokeModelCommand({
      modelId: 'global.anthropic.claude-sonnet-4-20250514-v1:0',
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 200,
        messages: [{
          role: 'user',
          content: prompt
        }]
      })
    }));
    
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    const summary = responseBody.content[0].text.trim();
    
    // Update DynamoDB with final results
    await dynamodb.send(new UpdateItemCommand({
      TableName: '${processingTable.tableName}',
      Key: { documentId: { S: documentId } },
      UpdateExpression: 'SET summary = :summary, processingStatus = :status, lastUpdated = :updated',
      ExpressionAttributeValues: {
        ':summary': { S: summary },
        ':status': { S: 'COMPLETED' },
        ':updated': { N: Date.now().toString() }
      }
    }));
    
    console.log('Summarization completed for:', documentId);
    
    return { documentId, summary };
    
  } catch (error) {
    console.error('Summarization Error:', error);
    await dynamodb.send(new UpdateItemCommand({
      TableName: '${processingTable.tableName}',
      Key: { documentId: { S: documentId } },
      UpdateExpression: 'SET processingStatus = :status, errorMessage = :error, lastUpdated = :updated',
      ExpressionAttributeValues: {
        ':status': { S: 'COMPLETED' },
        ':error': { S: error.message },
        ':updated': { N: Date.now().toString() }
      }
    }));
    
    return { documentId, error: error.message };
  }
};
      `),
      role: lambdaRole,
      timeout: cdk.Duration.minutes(5),
      environment: {
        TABLE_NAME: processingTable.tableName
      }
    });

    // API Gateway for frontend
    const api = new apigateway.RestApi(this, `IdpApi${suffix}`, {
      restApiName: `idp-api-${suffix}`,
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['*']
      }
    });

    // Upload endpoint Lambda
    const uploadFunction = new lambda.Function(this, `UploadFunction${suffix}`, {
      functionName: `idp-upload-${suffix}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { DynamoDBClient, PutItemCommand } = require('@aws-sdk/client-dynamodb');

const s3 = new S3Client({});
const dynamodb = new DynamoDBClient({});

exports.handler = async (event) => {
  console.log('Upload Event:', JSON.stringify(event, null, 2));
  
  try {
    const body = JSON.parse(event.body);
    const { fileName, fileType } = body;
    
    // Validate file type
    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowedTypes.includes(fileType)) {
      return {
        statusCode: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*'
        },
        body: JSON.stringify({ error: 'Invalid file type' })
      };
    }
    
    const documentId = Date.now().toString();
    const key = \`documents/\${documentId}.\${fileName.split('.').pop()}\`;
    
    // Generate presigned URL
    const command = new PutObjectCommand({
      Bucket: '${documentBucket.bucketName}',
      Key: key,
      ContentType: fileType
    });
    
    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });
    
    // Create DynamoDB record
    await dynamodb.send(new PutItemCommand({
      TableName: '${processingTable.tableName}',
      Item: {
        documentId: { S: documentId },
        fileName: { S: fileName },
        uploadTimestamp: { N: Date.now().toString() },
        fileType: { S: fileType },
        s3Key: { S: key },
        processingStatus: { S: 'PROCESSING' },
        lastUpdated: { N: Date.now().toString() }
      }
    }));
    
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*'
      },
      body: JSON.stringify({
        uploadUrl,
        documentId,
        key
      })
    };
    
  } catch (error) {
    console.error('Upload Error:', error);
    return {
      statusCode: 500,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*'
      },
      body: JSON.stringify({ error: error.message })
    };
  }
};
      `),
      role: lambdaRole,
      timeout: cdk.Duration.minutes(1),
      environment: {
        BUCKET_NAME: documentBucket.bucketName,
        TABLE_NAME: processingTable.tableName
      }
    });

    // Results endpoint Lambda
    const resultsFunction = new lambda.Function(this, `ResultsFunction${suffix}`, {
      functionName: `idp-results-${suffix}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
const { DynamoDBClient, ScanCommand, GetItemCommand } = require('@aws-sdk/client-dynamodb');

const dynamodb = new DynamoDBClient({});

exports.handler = async (event) => {
  console.log('Results Event:', JSON.stringify(event, null, 2));
  
  try {
    const documentId = event.pathParameters?.documentId;
    
    if (documentId) {
      // Get specific document
      const result = await dynamodb.send(new GetItemCommand({
        TableName: '${processingTable.tableName}',
        Key: { documentId: { S: documentId } }
      }));
      
      if (!result.Item) {
        return {
          statusCode: 404,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': '*'
          },
          body: JSON.stringify({ error: 'Document not found' })
        };
      }
      
      const item = {
        documentId: result.Item.documentId.S,
        fileName: result.Item.fileName?.S,
        uploadTimestamp: result.Item.uploadTimestamp?.N,
        fileType: result.Item.fileType?.S,
        processingStatus: result.Item.processingStatus?.S,
        extractedData: result.Item.extractedData?.S ? JSON.parse(result.Item.extractedData.S) : null,
        classification: result.Item.classification?.S,
        summary: result.Item.summary?.S,
        errorMessage: result.Item.errorMessage?.S,
        lastUpdated: result.Item.lastUpdated?.N
      };
      
      return {
        statusCode: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*'
        },
        body: JSON.stringify(item)
      };
      
    } else {
      // Get all documents
      const result = await dynamodb.send(new ScanCommand({
        TableName: '${processingTable.tableName}'
      }));
      
      const items = result.Items.map(item => ({
        documentId: item.documentId.S,
        fileName: item.fileName?.S,
        uploadTimestamp: item.uploadTimestamp?.N,
        fileType: item.fileType?.S,
        processingStatus: item.processingStatus?.S,
        classification: item.classification?.S,
        lastUpdated: item.lastUpdated?.N
      }));
      
      return {
        statusCode: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*'
        },
        body: JSON.stringify(items)
      };
    }
    
  } catch (error) {
    console.error('Results Error:', error);
    return {
      statusCode: 500,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*'
      },
      body: JSON.stringify({ error: error.message })
    };
  }
};
      `),
      role: lambdaRole,
      timeout: cdk.Duration.minutes(1),
      environment: {
        TABLE_NAME: processingTable.tableName
      }
    });

    // API Gateway endpoints
    const upload = api.root.addResource('upload');
    upload.addMethod('POST', new apigateway.LambdaIntegration(uploadFunction));

    const results = api.root.addResource('results');
    results.addMethod('GET', new apigateway.LambdaIntegration(resultsFunction));
    
    const resultById = results.addResource('{documentId}');
    resultById.addMethod('GET', new apigateway.LambdaIntegration(resultsFunction));

    // S3 trigger for OCR
    documentBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(ocrFunction),
      { prefix: 'documents/' }
    );

    // Outputs
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.url,
      description: 'API Gateway URL'
    });

    new cdk.CfnOutput(this, 'BucketName', {
      value: documentBucket.bucketName,
      description: 'S3 Bucket Name'
    });

    new cdk.CfnOutput(this, 'TableName', {
      value: processingTable.tableName,
      description: 'DynamoDB Table Name'
    });
  }
}

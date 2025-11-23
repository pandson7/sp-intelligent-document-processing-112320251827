# Technical Design Document

## Architecture Overview

The Intelligent Document Processing (IDP) application follows a serverless architecture using AWS services for document processing and a React frontend for user interaction. The system processes documents through a sequential pipeline: OCR extraction, classification, and summarization.

## System Components

### Frontend Layer
- **React Web Application**: Simple UI for document upload and results display
- **Local Development Server**: Runs on localhost for development and testing
- **File Upload Component**: Handles document selection and validation

### Backend Services
- **AWS Lambda Functions**: Serverless compute for processing pipeline stages
- **Amazon S3**: Document storage with event triggers
- **Amazon Textract**: OCR text and key-value extraction
- **Amazon Bedrock**: Claude 4 LLM for classification and summarization
- **Amazon DynamoDB**: Results storage and metadata management

### Infrastructure
- **AWS CDK**: Infrastructure as Code for deployment
- **Node.js Runtime**: Backend Lambda functions runtime

## Data Flow Architecture

```
User Upload → React UI → S3 Storage → Lambda Trigger → 
OCR (Textract) → Classification (Bedrock) → Summarization (Bedrock) → 
DynamoDB Storage → UI Display
```

## Component Details

### 1. Frontend Application (React)
- **Technology**: React with local development server
- **Responsibilities**:
  - Document upload interface
  - File format validation (JPEG, PNG, PDF)
  - Processing status display
  - Results visualization
- **Key Features**:
  - Drag-and-drop file upload
  - Real-time processing status updates
  - Document results display with extracted data, classification, and summary

### 2. Document Storage (Amazon S3)
- **Bucket Configuration**:
  - Event notifications for Lambda triggers
  - Appropriate IAM permissions for Lambda access
  - Organized folder structure for document types
- **Trigger Configuration**:
  - S3 PUT events trigger processing Lambda function
  - Metadata tags for tracking processing status

### 3. OCR Processing (Amazon Textract)
- **Service**: Amazon Textract AnalyzeDocument API
- **Input**: Document from S3 (JPEG, PNG, PDF)
- **Output**: JSON with extracted text and key-value pairs
- **Processing**:
  - Handle markdown-wrapped JSON responses
  - Parse and structure extracted data
  - Error handling for unsupported formats or processing failures

### 4. Document Classification (Amazon Bedrock)
- **Model**: Claude 4 LLM via Amazon Bedrock
- **Categories**: 
  - Dietary Supplement
  - Stationery
  - Kitchen Supplies
  - Medicine
  - Driver License
  - Invoice
  - W2
  - Other (default fallback)
- **Processing**:
  - Analyze extracted text content
  - Apply classification logic based on document content
  - Return single category classification

### 5. Document Summarization (Amazon Bedrock)
- **Model**: Claude 4 LLM via Amazon Bedrock
- **Input**: Extracted text from OCR stage
- **Output**: Concise summary highlighting key information
- **Processing**:
  - Generate contextual summaries based on document type
  - Maintain consistent summary length and format
  - Handle various document structures and content types

### 6. Data Storage (Amazon DynamoDB)
- **Table Structure**:
  ```
  Primary Key: documentId (String)
  Attributes:
  - fileName (String)
  - uploadTimestamp (Number)
  - fileSize (Number)
  - fileType (String)
  - s3Key (String)
  - processingStatus (String) // PROCESSING, COMPLETED, FAILED
  - extractedData (Map) // OCR results
  - classification (String)
  - summary (String)
  - errorMessage (String) // if processing fails
  - lastUpdated (Number)
  ```

## Processing Pipeline

### Stage 1: OCR Extraction
1. Lambda function triggered by S3 upload event
2. Call Amazon Textract AnalyzeDocument API
3. Parse response and handle markdown-wrapped JSON
4. Store extracted data in DynamoDB
5. Trigger next stage (Classification)

### Stage 2: Document Classification
1. Retrieve extracted text from DynamoDB
2. Call Amazon Bedrock with Claude 4 model
3. Apply classification prompt with predefined categories
4. Store classification result in DynamoDB
5. Trigger next stage (Summarization)

### Stage 3: Document Summarization
1. Retrieve extracted text from DynamoDB
2. Call Amazon Bedrock with Claude 4 model
3. Generate concise summary based on document content
4. Store summary in DynamoDB
5. Update processing status to COMPLETED

## Error Handling Strategy

### OCR Stage Errors
- Unsupported file formats: Log error, mark as FAILED
- Textract API errors: Retry with exponential backoff, then mark as FAILED
- JSON parsing errors: Log error, attempt manual parsing, fallback to raw text

### Classification Stage Errors
- Bedrock API errors: Retry with exponential backoff, default to "Other" category
- Invalid responses: Default to "Other" category, log for review

### Summarization Stage Errors
- Bedrock API errors: Retry with exponential backoff, mark as COMPLETED with partial results
- Content too large: Truncate content and retry, log warning

## Security Considerations

### IAM Roles and Policies
- Lambda execution roles with minimal required permissions
- S3 bucket policies restricting access to application resources
- DynamoDB table policies for read/write access

### Data Protection
- S3 server-side encryption for document storage
- DynamoDB encryption at rest
- Secure API endpoints with proper error handling

## Performance Considerations

### Scalability
- Lambda functions auto-scale based on demand
- DynamoDB on-demand billing for variable workloads
- S3 handles unlimited document storage

### Optimization
- Efficient Lambda function sizing for processing workloads
- DynamoDB query optimization for results retrieval
- Frontend caching for improved user experience

## Development and Deployment

### Infrastructure as Code
- AWS CDK for all infrastructure deployment
- Separate stacks for different environments
- Automated resource provisioning and configuration

### Local Development
- React development server for frontend testing
- AWS CLI for backend service interaction
- Sample document testing with ~/ea_sample_docs/idp_docs folder

## Testing Strategy

### End-to-End Testing
- Upload sample documents from test folder
- Verify complete pipeline processing
- Validate results accuracy and format

### Component Testing
- Individual Lambda function testing
- Frontend component testing
- API integration testing

## Monitoring and Logging

### CloudWatch Integration
- Lambda function logs and metrics
- DynamoDB performance metrics
- S3 access logs

### Error Tracking
- Centralized error logging
- Processing status monitoring
- Performance metrics collection

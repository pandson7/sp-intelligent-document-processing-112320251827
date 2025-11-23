# Intelligent Document Processing (IDP) Architecture Diagrams

This directory contains AWS architecture diagrams for the Intelligent Document Processing application, generated based on the technical design specification.

## Generated Diagrams

### 1. IDP Complete Architecture (`idp_complete_architecture.png`)
**Purpose**: Comprehensive overview of the entire IDP system architecture
**Components**:
- Frontend Layer: React Web Application
- Storage Layer: S3 Bucket for document storage
- Processing Pipeline: Three Lambda functions for OCR, classification, and summarization
- AI/ML Services: Amazon Textract and Amazon Bedrock (Claude 4)
- Data Storage: DynamoDB for metadata and results

**Key Features**:
- Shows all system components organized in logical clusters
- Illustrates the complete data flow from user upload to results display
- Demonstrates the serverless architecture approach

### 2. IDP Data Flow Sequence (`idp_data_flow_sequence.png`)
**Purpose**: Sequential processing stages with detailed service information
**Processing Stages**:
1. **Document Storage**: S3 storage for JPEG/PNG/PDF files
2. **OCR Processing**: Textract API for text and key-value extraction
3. **Classification**: Bedrock Claude 4 with 8 document categories
4. **Summarization**: Bedrock Claude 4 for content summary generation
5. **Results**: DynamoDB storage and results display

**Document Categories**:
- Dietary Supplement
- Stationery
- Kitchen Supplies
- Medicine
- Driver License
- Invoice
- W2
- Other (fallback)

### 3. IDP Detailed Pipeline (`idp_detailed_pipeline.png`)
**Purpose**: Linear view of the processing pipeline with service details
**Components**:
- User interaction through React App
- S3 Bucket for document storage
- Three specialized Lambda functions
- Amazon Textract for OCR processing
- Amazon Bedrock for AI/ML processing
- DynamoDB for results storage

**Data Flow**:
- User uploads document through React interface
- Document stored in S3 triggers OCR Lambda
- Sequential processing through classification and summarization
- Results stored in DynamoDB and displayed to user

### 4. IDP Simple (`idp_simple.png`)
**Purpose**: High-level overview of core components
**Components**:
- User interface
- S3 document storage
- Lambda processing function
- Textract OCR service
- Bedrock AI/ML service
- DynamoDB database

## Architecture Highlights

### Serverless Design
- **AWS Lambda**: Serverless compute for all processing stages
- **Amazon S3**: Event-driven triggers for processing pipeline
- **DynamoDB**: Serverless NoSQL database for results storage

### AI/ML Integration
- **Amazon Textract**: OCR and key-value extraction from documents
- **Amazon Bedrock**: Claude 4 LLM for classification and summarization
- **Intelligent Processing**: Context-aware document analysis

### Scalability Features
- Auto-scaling Lambda functions based on demand
- S3 unlimited storage capacity
- DynamoDB on-demand billing for variable workloads

### Security Considerations
- IAM roles with minimal required permissions
- S3 server-side encryption
- DynamoDB encryption at rest

## Processing Pipeline Details

### Stage 1: Document Upload
- User uploads document via React web interface
- Supported formats: JPEG, PNG, PDF
- Files stored in S3 with event notifications

### Stage 2: OCR Processing
- S3 PUT event triggers OCR Lambda function
- Amazon Textract analyzes document for text and key-value pairs
- Extracted data stored in DynamoDB
- Processing status updated

### Stage 3: Document Classification
- Classification Lambda triggered after OCR completion
- Amazon Bedrock (Claude 4) analyzes extracted text
- Document categorized into predefined categories
- Classification result stored in DynamoDB

### Stage 4: Document Summarization
- Summarization Lambda triggered after classification
- Amazon Bedrock (Claude 4) generates concise summary
- Summary based on document type and content
- Final results stored in DynamoDB

### Stage 5: Results Display
- React application retrieves results from DynamoDB
- Displays extracted data, classification, and summary
- Real-time processing status updates

## File Locations

All diagrams are stored in:
```
~/echo-architect-artifacts/sp-intelligent-document-processing-112320251827/generated-diagrams/
```

## Technical Implementation

The architecture follows AWS Well-Architected Framework principles:
- **Operational Excellence**: Infrastructure as Code with AWS CDK
- **Security**: IAM roles, encryption, secure API endpoints
- **Reliability**: Error handling, retry mechanisms, monitoring
- **Performance Efficiency**: Serverless auto-scaling, optimized Lambda sizing
- **Cost Optimization**: On-demand billing, efficient resource utilization

## Development and Testing

- Local React development server for frontend testing
- AWS CLI integration for backend service interaction
- Sample documents available in `~/ea_sample_docs/idp_docs/`
- End-to-end testing through complete pipeline processing

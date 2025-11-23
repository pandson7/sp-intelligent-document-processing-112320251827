import React, { useState, useEffect } from 'react';
import './App.css';

const API_BASE_URL = 'https://a6xng4kqwg.execute-api.us-east-1.amazonaws.com/prod';

interface Document {
  documentId: string;
  fileName: string;
  uploadTimestamp: string;
  fileType: string;
  processingStatus: string;
  classification?: string;
  summary?: string;
  extractedData?: any;
  errorMessage?: string;
  lastUpdated: string;
}

function App() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    fetchDocuments();
    const interval = setInterval(fetchDocuments, 3000); // Poll every 3 seconds
    return () => clearInterval(interval);
  }, []);

  const fetchDocuments = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/results`);
      if (response.ok) {
        const data = await response.json();
        setDocuments(data.sort((a: Document, b: Document) => 
          parseInt(b.uploadTimestamp) - parseInt(a.uploadTimestamp)
        ));
      }
    } catch (error) {
      console.error('Error fetching documents:', error);
    }
  };

  const fetchDocumentDetails = async (documentId: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/results/${documentId}`);
      if (response.ok) {
        const data = await response.json();
        setSelectedDocument(data);
      }
    } catch (error) {
      console.error('Error fetching document details:', error);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!file) return;

    // Validate file type
    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      alert('Please upload only JPEG, PNG, or PDF files.');
      return;
    }

    setUploading(true);

    try {
      // Get presigned URL
      const uploadResponse = await fetch(`${API_BASE_URL}/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: file.name,
          fileType: file.type,
        }),
      });

      if (!uploadResponse.ok) {
        throw new Error('Failed to get upload URL');
      }

      const { uploadUrl, documentId } = await uploadResponse.json();

      // Upload file to S3
      const s3Response = await fetch(uploadUrl, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type,
        },
      });

      if (!s3Response.ok) {
        throw new Error('Failed to upload file');
      }

      alert('File uploaded successfully! Processing will begin shortly.');
      fetchDocuments(); // Refresh the list

    } catch (error) {
      console.error('Upload error:', error);
      alert('Failed to upload file. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  };

  const formatTimestamp = (timestamp: string) => {
    return new Date(parseInt(timestamp)).toLocaleString();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'COMPLETED': return '#4CAF50';
      case 'PROCESSING': return '#FF9800';
      case 'CLASSIFICATION': return '#2196F3';
      case 'SUMMARIZATION': return '#9C27B0';
      case 'FAILED': return '#F44336';
      default: return '#757575';
    }
  };

  return (
    <div className="App">
      <header className="App-header">
        <h1>Intelligent Document Processing</h1>
        <p>Upload documents for OCR, classification, and summarization</p>
      </header>

      <main className="main-content">
        {/* Upload Section */}
        <section className="upload-section">
          <div
            className={`upload-area ${dragOver ? 'drag-over' : ''}`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
            <div className="upload-content">
              <div className="upload-icon">📄</div>
              <h3>Upload Document</h3>
              <p>Drag and drop a file here, or click to select</p>
              <p className="file-types">Supported: JPEG, PNG, PDF</p>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                disabled={uploading}
                className="file-input"
              />
              {uploading && <div className="uploading">Uploading...</div>}
            </div>
          </div>
        </section>

        <div className="content-grid">
          {/* Documents List */}
          <section className="documents-section">
            <h2>Documents ({documents.length})</h2>
            <div className="documents-list">
              {documents.map((doc) => (
                <div
                  key={doc.documentId}
                  className={`document-item ${selectedDocument?.documentId === doc.documentId ? 'selected' : ''}`}
                  onClick={() => fetchDocumentDetails(doc.documentId)}
                >
                  <div className="document-header">
                    <span className="document-name">{doc.fileName}</span>
                    <span
                      className="document-status"
                      style={{ color: getStatusColor(doc.processingStatus) }}
                    >
                      {doc.processingStatus}
                    </span>
                  </div>
                  <div className="document-meta">
                    <span className="document-time">{formatTimestamp(doc.uploadTimestamp)}</span>
                    {doc.classification && (
                      <span className="document-classification">{doc.classification}</span>
                    )}
                  </div>
                </div>
              ))}
              {documents.length === 0 && (
                <div className="no-documents">
                  No documents uploaded yet. Upload your first document to get started!
                </div>
              )}
            </div>
          </section>

          {/* Document Details */}
          <section className="details-section">
            {selectedDocument ? (
              <div className="document-details">
                <h2>Document Details</h2>
                <div className="detail-card">
                  <h3>📄 {selectedDocument.fileName}</h3>
                  <div className="detail-row">
                    <strong>Status:</strong>
                    <span style={{ color: getStatusColor(selectedDocument.processingStatus) }}>
                      {selectedDocument.processingStatus}
                    </span>
                  </div>
                  <div className="detail-row">
                    <strong>Uploaded:</strong>
                    <span>{formatTimestamp(selectedDocument.uploadTimestamp)}</span>
                  </div>
                  <div className="detail-row">
                    <strong>File Type:</strong>
                    <span>{selectedDocument.fileType}</span>
                  </div>
                </div>

                {selectedDocument.classification && (
                  <div className="detail-card">
                    <h3>🏷️ Classification</h3>
                    <div className="classification-result">
                      {selectedDocument.classification}
                    </div>
                  </div>
                )}

                {selectedDocument.summary && (
                  <div className="detail-card">
                    <h3>📝 Summary</h3>
                    <div className="summary-result">
                      {selectedDocument.summary}
                    </div>
                  </div>
                )}

                {selectedDocument.extractedData && (
                  <div className="detail-card">
                    <h3>🔍 Extracted Data</h3>
                    <div className="extracted-data">
                      {Object.entries(selectedDocument.extractedData)
                        .filter(([key]) => key !== '_fullText')
                        .map(([key, value]) => (
                          <div key={key} className="data-row">
                            <strong>{key}:</strong>
                            <span>{String(value)}</span>
                          </div>
                        ))}
                      {selectedDocument.extractedData._fullText && (
                        <div className="full-text">
                          <strong>Full Text:</strong>
                          <div className="text-content">
                            {selectedDocument.extractedData._fullText}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {selectedDocument.errorMessage && (
                  <div className="detail-card error-card">
                    <h3>⚠️ Error</h3>
                    <div className="error-message">
                      {selectedDocument.errorMessage}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="no-selection">
                <h2>Select a document</h2>
                <p>Click on a document from the list to view its details, classification, and summary.</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default App;

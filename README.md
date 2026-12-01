# MP Grievance Intelligence AI (V2)

> **Don't Just Resolve Complaints. Eliminate Their Root Causes.**  
> Location: Madhya Pradesh, India

## Overview

MP Grievance Intelligence AI V2 is a full-stack civic grievance and root-cause intelligence platform built with:
- **Backend**: Node.js, Express, `node:sqlite`, JWT + RBAC, Helmet, Rate Limiting, Multer
- **Frontend**: React, Vite, Tailwind CSS, Recharts, Leaflet, Lucide Icons

## Key Capabilities

1. **11-Department Grievance Taxonomy (A–K)** with 50+ subcategories, bilingual Hindi/English support, and emergency safety guidance.
2. **Multi-Stage AI Classification Engine**:
   - English / Hindi / Hinglish detection
   - Hierarchical Department → Category → Subcategory prediction
   - Cosine-similarity duplicate/related complaint detection (never auto-rejects)
   - Explainable classification reasons and confidence thresholds
3. **Root-Cause & Repeat-Complaint Intelligence**:
   - Clearly distinguishes **AI Hypotheses** from **Confirmed Findings**
   - Supporting evidence, alternative explanations, and preventive interventions
4. **6-Slot Promotional Carousel & Admin CMS**:
   - Six themed public awareness banners with Hindi & English messages
   - Admin-controlled banner text, image upload, and visibility toggles with audit logging
5. **Interactive Analytics & MP District Map**:
   - Recharts visualizations + Leaflet Madhya Pradesh district heatmap
   - Clear data provenance (Actual vs. Synthetic Demo records)

## Running Locally

### 1. Backend
```powershell
cd server
npm install
npm run dev
```
Runs on `http://localhost:5000`.

### 2. Frontend
```powershell
cd client
npm install
npm run dev
```
Runs on `http://localhost:5173`.

## Running Tests & Build

```powershell
cd server; npm test
cd client; npm run build
```

## Demo Accounts
- **Citizen**: `citizen@mp.gov.in` / `Citizen@123`
- **Officer**: `officer@mp.gov.in` / `Officer@123`
- **Admin**: `admin@mp.gov.in` / `Admin@123`
# MP-Grievance-Intelligence

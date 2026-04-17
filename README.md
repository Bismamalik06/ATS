# HR Applicant Tracking System

A web-based Applicant Tracking System that uses Google's Gemini AI to parse CVs and analyze job-candidate matches.

## Features

- Upload and parse CVs (PDF, DOCX, TXT)
- Extract candidate information using Gemini AI
- Job requirements input and matching analysis
- Candidate filtering and search
- Export candidates to Excel

## Deployment on Vercel

1. **Create a GitHub repository** and push this code to it.

2. **Connect to Vercel**:
   - Go to [vercel.com](https://vercel.com) and sign in
   - Click "New Project"
   - Import your GitHub repository
   - Vercel will automatically detect it as a static site with API routes

3. **Set Environment Variable**:
   - In your Vercel project dashboard, go to Settings > Environment Variables
   - Add a new variable:
     - Name: `API_KEY`
     - Value: Your Google Gemini API key (starts with `AIzaSy...`)
   - Make sure it's set for Production, Preview, and Development environments

4. **Deploy**:
   - Vercel will automatically deploy your project
   - Your site will be available at `https://your-project-name.vercel.app`

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Set environment variable:
   ```bash
   export API_KEY=your_gemini_api_key_here
   ```

3. Run locally:
   ```bash
   npm run dev
   ```

## Security Notes

- The Gemini API key is securely stored as an environment variable on the server
- API calls are made server-side, so the key is never exposed to the client
- All communication uses HTTPS in production

## File Structure

```
/
├── index.html          # Main HTML page
├── script.js           # Frontend JavaScript
├── package.json        # Dependencies
├── api/
│   └── gemini.js       # Serverless API function
└── README.md           # This file
```
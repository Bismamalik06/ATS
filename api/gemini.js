import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.API_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { action, ...data } = req.body;

  try {
    if (action === 'parseCV') {
      const { base64Data, mimeType } = data;

      const schema = {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Full name of the candidate.' },
          email: { type: 'string', description: 'Primary email address.' },
          phone: { type: 'string', description: 'Primary phone number.' },
          currentPosition: { type: 'string', description: 'The candidate\'s CURRENT job title if and only if the latest role is ongoing (\'Present\'/\'Current\' or no end date). If the most recent role ended in the past, set this to null.' },
          skills: {
            type: 'array',
            items: { type: 'string' },
            description: 'List of key technical and soft skills.'
          },
          yearsExperience: { type: 'number', description: 'Total years of professional work experience as a NUMBER (e.g., 5.0). If not certain, estimate conservatively from job dates and summary.' },
          educationLevel: { type: 'string', description: 'The highest degree obtained in plain words (e.g., Bachelor\'s, Master\'s, PhD).' },
          degreeShort: { type: 'string', description: 'Short code of the highest degree (e.g., BS, BSc, BE, MS, MSc, MCS, MBA, MPhil, PhD).' },
          degreeFull: { type: 'string', description: 'Full expanded name of the highest degree (e.g., Bachelor of Science, Master of Science, Master of Business Administration, Doctor of Philosophy).' },
          majorSubject: { type: 'string', description: 'Major/subject/discipline for the highest degree (e.g., Computer Science, Electrical Engineering).' },
          institute: { type: 'string', description: 'Name of the university or institution for the highest degree.' }
        },
        required: ['name', 'email', 'skills']
      };

      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

      const todayIso = new Date().toISOString().slice(0, 10);
      const prompt = `You are an expert HR data extractor. Today's date is ${todayIso}. Task: Analyze the resume and return STRICT JSON following the provided schema. Rules: (1) For currentPosition, return the title if and only if the most recent role is ongoing: end date is 'Present'/'Current', missing, OR a future date relative to ${todayIso}. Otherwise return null. (2) yearsExperience must be a number (e.g., 5.0). Derive from job dates and summary conservatively. (3) Provide education details: degreeShort as a common abbreviation (BS/BSc/BE, MS/MSc/MBA/MCS/MPhil, PhD), degreeFull as the expanded name (e.g., Bachelor of Science), and majorSubject from the degree line (e.g., Computer Science). (4) If information is not found, use null or an empty array.`;

      const result = await model.generateContent([
        prompt,
        {
          inlineData: {
            mimeType: mimeType,
            data: base64Data
          }
        }
      ]);

      const response = await result.response;
      const parsedData = JSON.parse(response.text());

      res.status(200).json(parsedData);

    } else if (action === 'analyzeMatch') {
      const { candidateData, jobRequirements } = data;

      const schema = {
        type: 'object',
        properties: {
          overallMatch: { type: 'number', description: 'Overall match percentage (0-100) based on skills, experience, education, and other relevant factors.' },
          skillsMatch: { type: 'number', description: 'Skills match percentage (0-100).' },
          experienceMatch: { type: 'number', description: 'Experience match percentage (0-100).' },
          educationMatch: { type: 'number', description: 'Education match percentage (0-100).' },
          reasoning: { type: 'string', description: 'Brief explanation of the match calculation.' }
        },
        required: ['overallMatch', 'skillsMatch', 'experienceMatch', 'educationMatch', 'reasoning']
      };

      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

      const prompt = `You are an expert HR recruiter analyzing job-candidate matches.

Job Requirements:
${jobRequirements.description ? `Description: ${jobRequirements.description}` : ''}
${jobRequirements.specification ? `Specification: ${jobRequirements.specification}` : ''}

Candidate Profile:
- Name: ${candidateData.name || 'Unknown'}
- Current Position: ${candidateData.currentPosition || 'Not specified'}
- Years of Experience: ${candidateData.yearsExperience || 0}
- Skills: ${(candidateData.skills || []).join(', ')}
- Education: ${candidateData.educationLevel || 'Not specified'} ${candidateData.degreeFull ? `(${candidateData.degreeFull})` : ''}
- Major: ${candidateData.majorSubject || ''}
- Institute: ${candidateData.institute || ''}

Task: Analyze how well this candidate matches the job requirements and return a JSON response with match percentages. Consider:
1. Skills alignment with job requirements
2. Experience level appropriateness
3. Education qualifications
4. Overall fit for the role

Provide realistic percentages based on actual alignment. If information is missing, be conservative in scoring.`;

      const result = await model.generateContent([prompt]);

      const response = await result.response;
      const matchData = JSON.parse(response.text());

      res.status(200).json(matchData);

    } else {
      res.status(400).json({ error: 'Invalid action' });
    }

  } catch (error) {
    console.error('Error in Gemini API:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
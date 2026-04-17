
// DOM Elements
const cvFileInput = document.getElementById('cv-file-input');
const dropZone = document.getElementById('drop-zone');
const fileListContainer = document.getElementById('file-list');
const parsingProgress = document.getElementById('parsing-progress');
const parsingStatus = document.getElementById('parsing-status');
const candidatesList = document.getElementById('candidates-list');
const emptyState = document.getElementById('empty-state');
const errorState = document.getElementById('error-state');
const errorMessage = document.getElementById('error-message');
const candidateCount = document.getElementById('candidate-count');
const exportContainer = document.getElementById('export-container');

const applyFiltersBtn = document.getElementById('apply-filters-btn');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const exportBtn = document.getElementById('export-btn');

// Job Requirements DOM Elements
const jobDescriptionInput = document.getElementById('job-description');
const jobSpecificationInput = document.getElementById('job-specification');
const analyzeMatchesBtn = document.getElementById('analyze-matches-btn');
const clearJobReqBtn = document.getElementById('clear-job-req-btn');

const filterInputs = {
    experience: document.getElementById('filter-experience'),
    education: document.getElementById('filter-education'),
    position: document.getElementById('filter-position'),
    skills: document.getElementById('filter-skills'),
    institute: document.getElementById('filter-institute'),
    matchPercentage: document.getElementById('filter-match-percentage'),
};

// App State
let allCandidates = [];
let filteredCandidates = [];
let isParsing = false;
let jobRequirements = {
    description: '',
    specification: ''
};
let matchAnalysis = null;
// Cache parsed results by file content hash to keep results consistent across re-uploads
const PARSER_VERSION = 'v3-education-details';
const parsedCache = new Map(); // key: `${PARSER_VERSION}:${sha256(base64)}` → normalized candidate

// Utils: sha256 of a base64 string (returns hex string)
async function sha256Base64(base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hashArray = Array.from(new Uint8Array(digest));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Event Listeners
dropZone.addEventListener('click', () => cvFileInput.click());
cvFileInput.addEventListener('change', handleFileSelect);
dropZone.addEventListener('dragover', handleDragOver);
dropZone.addEventListener('dragleave', handleDragLeave);
dropZone.addEventListener('drop', handleDrop);

applyFiltersBtn.addEventListener('click', applyFilters);
resetFiltersBtn.addEventListener('click', resetFilters);
exportBtn.addEventListener('click', exportToExcel);

// Job Requirements Event Listeners
analyzeMatchesBtn.addEventListener('click', analyzeJobMatches);
clearJobReqBtn.addEventListener('click', clearJobRequirements);
jobDescriptionInput.addEventListener('input', updateJobRequirements);
jobSpecificationInput.addEventListener('input', updateJobRequirements);


function displayError(message) {
  candidatesList.innerHTML = '';
  emptyState.style.display = 'none';
  errorState.style.display = 'block';
  errorMessage.textContent = message;
  parsingProgress.style.display = 'none';
  isParsing = false;
}

function handleFileSelect(event) {
    processFiles(event.target.files);
}

function handleDragOver(event) {
    event.preventDefault();
    dropZone.classList.add('border-brand-primary');
}

function handleDragLeave(event) {
    event.preventDefault();
    dropZone.classList.remove('border-brand-primary');
}

function handleDrop(event) {
    event.preventDefault();
    dropZone.classList.remove('border-brand-primary');
    processFiles(event.dataTransfer.files);
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result;
      const base64Data = dataUrl.substring(dataUrl.indexOf(',') + 1);
      resolve(base64Data);
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}

function updateFileList(files) {
    fileListContainer.innerHTML = `${files.length} file(s) selected: ${Array.from(files).map(f => f.name).join(', ')}`;
}

async function processFiles(files) {
    if (isParsing || files.length === 0) return;

    isParsing = true;
    updateFileList(files);
    parsingProgress.style.display = 'flex';
    errorState.style.display = 'none';
    
    const newCandidates = [];
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        parsingStatus.textContent = `Parsing (${i + 1}/${files.length}): ${file.name}`;
        try {
            const base64Data = await readFileAsBase64(file);
            const fileHash = await sha256Base64(base64Data);
            const cacheKey = `${PARSER_VERSION}:${fileHash}`;

            let normalized;
            if (parsedCache.has(cacheKey)) {
                normalized = parsedCache.get(cacheKey);
            } else {
                const parsedData = await parseCvFileFromBase64(base64Data, file.type);
                normalized = normalizeParsedCandidate(parsedData);
                parsedCache.set(cacheKey, normalized);
            }

            if (normalized) {
                // Deduplicate by hash: update existing candidate if present
                const existingIndex = allCandidates.findIndex(c => c.fileHash === fileHash);
                const candidateRecord = { id: existingIndex >= 0 ? allCandidates[existingIndex].id : `${fileHash}`,
                    fileHash, ...normalized, fileName: file.name };

                if (existingIndex >= 0) {
                    allCandidates[existingIndex] = candidateRecord;
                } else {
                    newCandidates.push(candidateRecord);
                }
            }
        } catch (error) {
            console.error(`Failed to parse ${file.name}:`, error);
            displayError(`An error occurred while parsing ${file.name}. Check the console for details.`);
            // Stop further processing on error
            isParsing = false;
            parsingProgress.style.display = 'none';
            return;
        }
    }

    allCandidates.push(...newCandidates);
    applyFilters(); // This will render the new candidates

    isParsing = false;
    parsingProgress.style.display = 'none';
    fileListContainer.innerHTML = '';
    cvFileInput.value = ''; // Reset file input
}

async function parseCvFileFromBase64(base64Data, mimeType) {
  try {
    const response = await fetch('/api/gemini', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'parseCV',
        base64Data,
        mimeType
      })
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("Error parsing CV with Gemini:", error);
    throw error;
  }
}

// Normalize parsed candidate fields for consistent UI/filtering/export behavior
function normalizeParsedCandidate(candidate) {
    const normalized = { ...candidate };
    normalized.yearsExperience = parseYearsExperience(candidate?.yearsExperience);
    // Enforce null when empty/placeholder for currentPosition
    if (normalized.currentPosition != null) {
        const cp = String(normalized.currentPosition).trim();
        normalized.currentPosition = cp.length > 0 ? cp : null;
    }
    // Normalize phone to digits-only for consistent display/export
    if (candidate?.phone != null) {
        const digits = String(candidate.phone).match(/\d+/g);
        normalized.phone = digits ? digits.join('') : '';
    }
    // Ensure skills is an array of strings
    if (!Array.isArray(normalized.skills)) {
        normalized.skills = [];
    } else {
        normalized.skills = normalized.skills.map(s => String(s).trim()).filter(Boolean);
    }
    // Backfill degreeShort/degreeFull/majorSubject heuristically if missing
    const level = String(candidate?.educationLevel || '').toLowerCase();
    if (!candidate?.degreeShort) {
        if (/(^|\b)b(\.|)s(c|)\b|bachelor/.test(level)) normalized.degreeShort = 'BS';
        else if (/\bms\b|m\.s\.|master/.test(level)) normalized.degreeShort = 'MS';
        else if (/\bmba\b/.test(level)) normalized.degreeShort = 'MBA';
        else if (/\bmphil\b/.test(level)) normalized.degreeShort = 'MPhil';
        else if (/\bphd\b|doctor of philosophy/.test(level)) normalized.degreeShort = 'PhD';
    }
    if (!candidate?.degreeFull) {
        if (normalized.degreeShort === 'BS') normalized.degreeFull = 'Bachelor of Science';
        else if (normalized.degreeShort === 'MS') normalized.degreeFull = 'Master of Science';
        else if (normalized.degreeShort === 'MBA') normalized.degreeFull = 'Master of Business Administration';
        else if (normalized.degreeShort === 'MPhil') normalized.degreeFull = 'Master of Philosophy';
        else if (normalized.degreeShort === 'PhD') normalized.degreeFull = 'Doctor of Philosophy';
    }
    // Normalize text fields
    ["name","email","phone","currentPosition","educationLevel","institute","degreeShort","degreeFull","majorSubject"].forEach(k => {
        if (normalized[k] == null) return;
        normalized[k] = String(normalized[k]).trim();
    });
    return normalized;
}

function parseYearsExperience(value) {
    if (value == null) return null;
    if (typeof value === 'number' && Number.isFinite(value)) {
        return clampAndRoundYears(value);
    }
    const str = String(value).toLowerCase();
    // Handle ranges like "3-5 years" → use the LOWER (conservative) bound
    const rangeMatch = str.match(/(\d+(?:\.\d+)?)\s*[-to]+\s*(\d+(?:\.\d+)?)/);
    if (rangeMatch) {
        const lo = parseFloat(rangeMatch[1]);
        if (!Number.isNaN(lo)) return clampAndRoundYears(lo);
    }
    // Handle "+" like "8+ years"
    const plusMatch = str.match(/(\d+(?:\.\d+)?)\s*\+/);
    if (plusMatch) {
        const n = parseFloat(plusMatch[1]);
        if (!Number.isNaN(n)) return clampAndRoundYears(n);
    }
    // Handle phrases like "over 7 years", "at least 4 years", "more than 10"
    const phraseMatch = str.match(/(?:over|at least|more than)\s+(\d+(?:\.\d+)?)/);
    if (phraseMatch) {
        const n = parseFloat(phraseMatch[1]);
        if (!Number.isNaN(n)) return clampAndRoundYears(n);
    }
    // Fallback: first number in the string
    const numMatch = str.match(/\d+(?:\.\d+)?/);
    if (numMatch) {
        const n = parseFloat(numMatch[0]);
        if (!Number.isNaN(n)) return clampAndRoundYears(n);
    }
    return null;
}

function clampAndRoundYears(n) {
    const clamped = Math.max(0, Math.min(60, n));
    return Math.round(clamped * 10) / 10; // one decimal place
}

function renderCandidates() {
    candidatesList.innerHTML = '';
    candidateCount.textContent = filteredCandidates.length;

    if (allCandidates.length === 0) {
      emptyState.style.display = 'block';
      exportContainer.hidden = true;
    } else if (filteredCandidates.length === 0) {
        emptyState.querySelector('h3').textContent = 'No candidates match filters';
        emptyState.querySelector('p').textContent = 'Try adjusting or resetting your filters.';
        emptyState.style.display = 'block';
        exportContainer.hidden = true;
    }
     else {
        emptyState.style.display = 'none';
        exportContainer.hidden = false;
        
        // Sort candidates by match percentage if available
        const sortedCandidates = [...filteredCandidates];
        if (matchAnalysis) {
            sortedCandidates.sort((a, b) => {
                const matchA = getMatchPercentage(a.id) || 0;
                const matchB = getMatchPercentage(b.id) || 0;
                return matchB - matchA; // Sort by highest match first
            });
        }
        
        sortedCandidates.forEach(candidate => {
            const card = document.createElement('div');
            card.className = 'p-6 border rounded-lg bg-gray-50 shadow-sm';
            
            const matchPercentage = getMatchPercentage(candidate.id);
            const matchBadge = matchPercentage !== null ? `
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getMatchColorClass(matchPercentage)} ml-3">
                    ${matchPercentage.toFixed(1)}% Match
                </span>
            ` : '';
            
            const skillsHtml = (candidate.skills && candidate.skills.length > 0)
                ? candidate.skills.map(skill => `<span class="inline-block bg-blue-100 text-blue-800 text-xs font-medium mr-2 mb-2 px-2.5 py-0.5 rounded-full">${skill}</span>`).join('')
                : '<span class="text-gray-500 text-sm">Not specified</span>';

            card.innerHTML = `
                <div class="p-6 border rounded-lg bg-gray-50 shadow-sm">
                    <div class="flex justify-between items-start">
                        <div class="flex-1">
                            <div class="flex items-center mb-1">
                                <h3 class="text-lg font-bold text-brand-primary">${candidate.name || 'N/A'}</h3>
                                ${matchBadge}
                            </div>
                            <p class="text-sm font-medium text-gray-700">${candidate.currentPosition || 'Position not specified'}</p>
                            <p class="text-sm text-gray-500">${candidate.email || ''} ${candidate.phone ? `• ${candidate.phone}`: ''}</p>
                        </div>
                        <div class="text-right text-sm ml-4">
                            <p class="font-semibold">${candidate.yearsExperience != null ? candidate.yearsExperience.toFixed(1) : 'N/A'}</p>
                            <p class="text-xs text-gray-500">years of experience</p>
                            <p class="text-gray-600">${candidate.degreeFull || candidate.educationLevel || ''}${candidate.degreeShort ? ` (${candidate.degreeShort})` : ''}</p>
                            <p class="text-gray-500">${candidate.majorSubject ? `${candidate.majorSubject} • ` : ''}${candidate.institute || ''}</p>
                        </div>
                    </div>
                    <div class="mt-4 pt-4 border-t">
                        <h4 class="text-sm font-semibold text-gray-600 mb-2">Skills</h4>
                        <div class="flex flex-wrap">
                            ${skillsHtml}
                        </div>
                    </div>
                </div>
            `;
            candidatesList.appendChild(card);
        });
    }
}

function getMatchColorClass(percentage) {
    if (percentage >= 80) return 'bg-green-100 text-green-800';
    if (percentage >= 60) return 'bg-yellow-100 text-yellow-800';
    if (percentage >= 40) return 'bg-orange-100 text-orange-800';
    return 'bg-red-100 text-red-800';
}

function applyFilters() {
    const filters = {
        experience: parseFloat(filterInputs.experience.value) || 0,
        education: filterInputs.education.value.toLowerCase(),
        position: filterInputs.position.value.toLowerCase(),
        skills: filterInputs.skills.value.toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
        institute: filterInputs.institute.value.toLowerCase(),
        matchPercentage: parseFloat(filterInputs.matchPercentage.value) || 0,
    };

    filteredCandidates = allCandidates.filter(c => {
        const candidatePosition = (c.currentPosition || '').toLowerCase();
        const candidateInstitute = (c.institute || '').toLowerCase();
        const candidateEducation = (c.educationLevel || '').toLowerCase();
        const candidateSkills = (c.skills || []).map(s => s.toLowerCase());

        if (filters.experience > 0 && (c.yearsExperience ?? 0) < filters.experience) return false;
        if (filters.position && !candidatePosition.includes(filters.position)) return false;
        if (filters.institute && !candidateInstitute.includes(filters.institute)) return false;
        if (filters.education !== 'any' && !candidateEducation.includes(filters.education)) return false;
        if (filters.skills.length > 0 && !filters.skills.every(skill => candidateSkills.some(cs => cs.includes(skill)))) return false;
        
        // Filter by match percentage if available
        if (filters.matchPercentage > 0 && matchAnalysis) {
            const matchPercentage = getMatchPercentage(c.id);
            if (matchPercentage === null || matchPercentage < filters.matchPercentage) return false;
        }
        
        return true;
    });

    renderCandidates();
}

function resetFilters() {
    Object.values(filterInputs).forEach(input => {
        if (input.tagName === 'SELECT') {
            input.selectedIndex = 0;
        } else {
            input.value = '';
        }
    });
    // Reset empty state text to default
    emptyState.querySelector('h3').textContent = 'No candidates found';
    emptyState.querySelector('p').textContent = 'Upload CVs or adjust your filters.';
    applyFilters();
}

function exportToExcel() {
    if (filteredCandidates.length === 0) return;

    const headers = ['Name', 'Email', 'Phone', 'Current Position', 'Years of Experience', 'Education Level', 'Degree Short', 'Degree Full', 'Major Subject', 'Institute', 'Skills', 'Source File'];
    if (matchAnalysis) {
        headers.push('Match Percentage');
    }
    
    const rows = filteredCandidates.map(c => {
        const phoneText = (c.phone || '').toString();
        const baseRow = [
            c.name || '',
            c.email || '',
            // Prefix with apostrophe to force Excel to treat as text (no formula/scientific format)
            phoneText ? `\u2019${phoneText}` : '',
            c.currentPosition || '',
            c.yearsExperience != null ? (Math.round(c.yearsExperience * 10) / 10) : '',
            c.educationLevel || '',
            c.degreeShort || '',
            c.degreeFull || '',
            c.majorSubject || '',
            c.institute || '',
            (c.skills || []).join(', '),
            c.fileName || ''
        ];
        
        if (matchAnalysis) {
            const matchPercentage = getMatchPercentage(c.id);
            baseRow.push(matchPercentage !== null ? `${matchPercentage.toFixed(1)}%` : '');
        }
        
        return baseRow;
    });

    // Build HTML table with styled header (works when saved as .xls)
    const headerStyle = 'font-weight:bold;background:#E5F1FB;color:#00338D;border:1px solid #cccccc;padding:6px;text-align:left;';
    const cellStyle = 'border:1px solid #cccccc;padding:6px;text-align:left;';

    const thead = `<thead><tr>${headers.map(h => `<th style="${headerStyle}">${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
    const tbody = `<tbody>${rows.map(r => `<tr>${r.map(v => `<td style="${cellStyle}">${escapeHtml(String(v))}</td>`).join('')}</tr>`).join('')}</tbody>`;
    const table = `<table>${thead}${tbody}</table>`;

    const html = `\ufeff<html><head><meta charset="utf-8" /></head><body>${table}</body></html>`;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'candidates_export.xls';
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
}

function escapeHtml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Job Requirements Functions
function updateJobRequirements() {
    jobRequirements.description = jobDescriptionInput.value.trim();
    jobRequirements.specification = jobSpecificationInput.value.trim();
}

function clearJobRequirements() {
    jobDescriptionInput.value = '';
    jobSpecificationInput.value = '';
    jobRequirements.description = '';
    jobRequirements.specification = '';
    matchAnalysis = null;
    renderCandidates(); // Re-render to remove match percentages
}

async function analyzeJobMatches() {
    updateJobRequirements();

    if (!jobRequirements.description && !jobRequirements.specification) {
        displayError("Please enter job description or job specification to analyze matches.");
        return;
    }

    if (allCandidates.length === 0) {
        displayError("No candidates found. Please upload CVs first.");
        return;
    }

    isParsing = true;
    parsingProgress.style.display = 'flex';
    parsingStatus.textContent = 'Analyzing job matches...';
    errorState.style.display = 'none';

    try {
        const matches = [];
        
        for (let i = 0; i < allCandidates.length; i++) {
            const candidate = allCandidates[i];
            parsingStatus.textContent = `Analyzing match (${i + 1}/${allCandidates.length}): ${candidate.name || 'Unknown'}`;
            
            const matchPercentage = await calculateMatchPercentage(candidate);
            matches.push({
                candidateId: candidate.id,
                percentage: matchPercentage
            });
        }

        matchAnalysis = matches;
        applyFilters(); // This will re-render with match percentages
        
    } catch (error) {
        console.error("Error analyzing job matches:", error);
        displayError("An error occurred while analyzing job matches. Check the console for details.");
    } finally {
        isParsing = false;
        parsingProgress.style.display = 'none';
    }
}

async function calculateMatchPercentage(candidate) {
    try {
        const candidateData = {
            name: candidate.name || 'Unknown',
            currentPosition: candidate.currentPosition || 'Not specified',
            yearsExperience: candidate.yearsExperience || 0,
            skills: candidate.skills || [],
            educationLevel: candidate.educationLevel || 'Not specified',
            degreeFull: candidate.degreeFull || '',
            majorSubject: candidate.majorSubject || '',
            institute: candidate.institute || ''
        };

        const response = await fetch('/api/gemini', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                action: 'analyzeMatch',
                candidateData,
                jobRequirements
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        return data.overallMatch;

    } catch (error) {
        console.error("Error calculating match percentage:", error);
        return 0; // Return 0% match on error
    }
}

function getMatchPercentage(candidateId) {
    if (!matchAnalysis) return null;
    const match = matchAnalysis.find(m => m.candidateId === candidateId);
    return match ? match.percentage : null;
}

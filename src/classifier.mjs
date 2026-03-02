// classifier.mjs - OpenClaw ModelMesh prompt classifier

import { CONFIG } from './config.mjs';

/**
 * Count keyword matches in text (case-insensitive)
 */
function countKeywordMatches(text, keywords) {
  const lowerText = text.toLowerCase();
  let count = 0;
  
  for (const keyword of keywords) {
    const lowerKeyword = keyword.toLowerCase();
    // Simple substring match - could be improved with word boundaries
    const matches = lowerText.split(lowerKeyword).length - 1;
    count += matches;
  }
  
  return count;
}

/**
 * Score a keyword dimension based on match count
 */
function scoreKeywordDimension(text, config) {
  const count = countKeywordMatches(text, config.keywords);
  
  if (count === 0) return config.scores.none;
  if (count >= config.high) return config.scores.high;
  if (count >= config.low) return config.scores.low;
  
  return config.scores.none;
}

/**
 * Estimate token count (rough approximation: 1 token ≈ 4 chars)
 */
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

/**
 * Score token count dimension
 */
function scoreTokenCount(tokenCount) {
  if (tokenCount < CONFIG.TOKEN_THRESHOLDS.SHORT) return -1.0;
  if (tokenCount > CONFIG.TOKEN_THRESHOLDS.LONG) return 1.0;
  
  // Linear interpolation between SHORT and LONG
  const range = CONFIG.TOKEN_THRESHOLDS.LONG - CONFIG.TOKEN_THRESHOLDS.SHORT;
  const position = tokenCount - CONFIG.TOKEN_THRESHOLDS.SHORT;
  return (position / range) * 2 - 1; // Map to [-1, 1]
}

/**
 * Score multi-step patterns
 */
function scoreMultiStepPatterns(text) {
  let matchCount = 0;
  
  for (const pattern of CONFIG.MULTI_STEP_PATTERNS) {
    if (pattern.test(text)) matchCount++;
  }
  
  if (matchCount === 0) return -0.3;
  if (matchCount === 1) return 0.4;
  return 0.8;
}

/**
 * Score question complexity based on question marks
 */
function scoreQuestionComplexity(text) {
  const questionMarks = (text.match(/\?/g) || []).length;
  
  if (questionMarks === 0) return 0.0;
  if (questionMarks === 1) return 0.1;
  if (questionMarks === 2) return 0.3;
  return 0.5; // 3+
}

/**
 * Compute sigmoid confidence based on distance from nearest boundary
 */
function computeConfidence(score) {
  const boundaries = [
    CONFIG.TIER_BOUNDARIES.SIMPLE,
    CONFIG.TIER_BOUNDARIES.MEDIUM,
    CONFIG.TIER_BOUNDARIES.COMPLEX
  ];
  
  // Find distance to nearest boundary
  const distances = boundaries.map(b => Math.abs(score - b));
  const minDistance = Math.min(...distances);
  
  // Sigmoid: 1 / (1 + exp(-k * distance))
  const confidence = 1 / (1 + Math.exp(-CONFIG.CONFIDENCE_SIGMOID_K * minDistance));
  
  return confidence;
}

/**
 * Select tier based on weighted score
 */
function selectTier(score, signals, estimatedTokens) {
  const { TIER_BOUNDARIES, TOKEN_THRESHOLDS, MIN_CONFIDENCE_FOR_TIER } = CONFIG;
  
  // Override: 2+ reasoning markers at high confidence → REASONING
  const reasoningCount = countKeywordMatches(signals.text, CONFIG.KEYWORDS.reasoningMarkers.keywords);
  if (reasoningCount >= 2) {
    return { tier: 'REASONING', confidence: 0.95 };
  }
  
  // Override: Very large context → COMPLEX
  if (estimatedTokens > TOKEN_THRESHOLDS.VERY_LONG) {
    return { tier: 'COMPLEX', confidence: 0.90 };
  }
  
  // Compute confidence
  const confidence = computeConfidence(score);
  
  // If confidence is low, default to MEDIUM
  if (confidence < MIN_CONFIDENCE_FOR_TIER) {
    return { tier: 'MEDIUM', confidence };
  }
  
  // Select tier based on score
  if (score < TIER_BOUNDARIES.SIMPLE) {
    return { tier: 'SIMPLE', confidence };
  } else if (score < TIER_BOUNDARIES.MEDIUM) {
    return { tier: 'MEDIUM', confidence };
  } else if (score < TIER_BOUNDARIES.COMPLEX) {
    return { tier: 'COMPLEX', confidence };
  } else {
    return { tier: 'REASONING', confidence };
  }
}

/**
 * Main classification function
 * @param {string} prompt - The user's last message to classify
 * @param {number} estimatedTokens - Estimated token count for the full request
 * @returns {object} - { tier, confidence, score, signals, model }
 */
export function classify(prompt, estimatedTokens) {
  const tokenCount = estimateTokens(prompt);
  
  // Score each dimension
  const scores = {
    tokenCount: scoreTokenCount(tokenCount) * CONFIG.WEIGHTS.tokenCount,
    codePresence: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.codePresence) * CONFIG.WEIGHTS.codePresence,
    reasoningMarkers: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.reasoningMarkers) * CONFIG.WEIGHTS.reasoningMarkers,
    technicalTerms: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.technicalTerms) * CONFIG.WEIGHTS.technicalTerms,
    creativeMarkers: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.creativeMarkers) * CONFIG.WEIGHTS.creativeMarkers,
    simpleIndicators: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.simpleIndicators) * CONFIG.WEIGHTS.simpleIndicators,
    multiStepPatterns: scoreMultiStepPatterns(prompt) * CONFIG.WEIGHTS.multiStepPatterns,
    questionComplexity: scoreQuestionComplexity(prompt) * CONFIG.WEIGHTS.questionComplexity,
    imperativeVerbs: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.imperativeVerbs) * CONFIG.WEIGHTS.imperativeVerbs,
    constraintCount: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.constraintCount) * CONFIG.WEIGHTS.constraintCount,
    outputFormat: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.outputFormat) * CONFIG.WEIGHTS.outputFormat,
    referenceComplexity: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.referenceComplexity) * CONFIG.WEIGHTS.referenceComplexity,
    negationComplexity: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.negationComplexity) * CONFIG.WEIGHTS.negationComplexity,
    domainSpecific: scoreKeywordDimension(prompt, CONFIG.KEYWORDS.domainSpecific) * CONFIG.WEIGHTS.domainSpecific
  };
  
  // Compute weighted sum
  const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
  
  // Map from [-1, 1] to [0, 1] range for tier selection
  // This makes the boundaries more intuitive
  const normalizedScore = (totalScore + 1) / 2;
  
  // Select tier
  const { tier, confidence } = selectTier(normalizedScore, { text: prompt }, estimatedTokens);
  
  // Get model for tier
  const model = CONFIG.TIER_MODELS[tier].primary;
  
  return {
    tier,
    confidence: Math.round(confidence * 100) / 100,
    score: Math.round(normalizedScore * 1000) / 1000,
    signals: {
      tokenCount,
      estimatedTokens,
      scores: Object.fromEntries(
        Object.entries(scores).map(([k, v]) => [k, Math.round(v * 1000) / 1000])
      )
    },
    model
  };
}

// Self-test when run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('🧪 Classifier Self-Test\n');
  
  const testCases = [
    // SIMPLE tier
    { name: 'Simple question', prompt: 'What is the capital of France?', expectedTier: 'SIMPLE' },
    { name: 'Simple greeting', prompt: 'Hello, how are you?', expectedTier: 'SIMPLE' },
    { name: 'Simple lookup', prompt: 'Who is the CEO of Apple?', expectedTier: 'SIMPLE' },
    { name: 'Translation', prompt: 'Translate hello to Spanish', expectedTier: 'SIMPLE' },
    // MEDIUM tier
    { name: 'Code generation', prompt: 'Write a function in JavaScript that implements binary search', expectedTier: 'MEDIUM' },
    { name: 'React component', prompt: 'Write a React component for a search bar with debounce and TypeScript', expectedTier: 'MEDIUM' },
    { name: 'Email draft', prompt: 'Draft a professional email requesting API access for our SaaS platform', expectedTier: 'MEDIUM' },
    { name: 'Multi-step task', prompt: 'First analyze the requirements, then design the schema, and finally implement the migration', expectedTier: 'MEDIUM' },
    // COMPLEX tier
    { name: 'Technical architecture', prompt: 'Design a distributed microservices architecture for a high-throughput payment processing API with kubernetes, database sharding, and event-driven communication', expectedTier: 'COMPLEX' },
    { name: 'Full-stack build', prompt: 'Build a complete authentication system with OAuth, JWT tokens, Redis session store, rate limiting middleware, and PostgreSQL user management', expectedTier: 'COMPLEX' },
    // REASONING tier
    { name: 'Math proof', prompt: 'Prove that the square root of 2 is irrational using proof by contradiction', expectedTier: 'REASONING' },
    { name: 'Formal logic', prompt: 'Derive the solution step by step using mathematical induction and prove the theorem formally', expectedTier: 'REASONING' },
  ];
  
  for (const testCase of testCases) {
    const result = classify(testCase.prompt, estimateTokens(testCase.prompt));
    const match = result.tier === testCase.expectedTier ? '✅' : '❌';
    
    console.log(`${match} ${testCase.name}`);
    console.log(`   Prompt: "${testCase.prompt.substring(0, 60)}..."`);
    console.log(`   Expected: ${testCase.expectedTier} | Got: ${result.tier} (confidence: ${result.confidence}, score: ${result.score})`);
    console.log(`   Model: ${result.model}\n`);
  }
}

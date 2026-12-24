export type AtsCheckItem = {
  id: string;
  label: string;
  passed: boolean;
  weight: number;
  detail: string;
};

export type AtsAssessmentResult = {
  score: number;
  checks: AtsCheckItem[];
  matchedKeywords: string[];
  missingKeywords: string[];
  disclaimer: string;
};

const STOP_WORDS = new Set([
  "with", "from", "that", "this", "will", "have", "your", "about",
  "into", "over", "more", "than", "also", "such", "been", "were",
  "they", "their", "them", "what", "when", "where", "which", "while",
  "must", "should", "could", "would", "able", "team", "work", "role",
  "year", "years", "experience", "required", "preferred", "strong",
]);

function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));

  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 15)
    .map(([word]) => word);
}

export function evaluateCvAts(params: {
  cvText: string;
  jobDescription?: string;
  language: "en-ZA" | "af-ZA";
}): AtsAssessmentResult {
  const cv = params.cvText.trim();
  const lower = cv.toLowerCase();
  const wordCount = cv.split(/\s+/).filter(Boolean).length;

  const hasEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(cv);
  const hasPhone = /(?:\+?\d[\d\s\-()]{7,}\d)/.test(cv);
  const hasExperienceHeading =
    params.language === "af-ZA"
      ? /(werkervaring|ervaring|experience|employment)/i.test(lower)
      : /(experience|employment|work history)/i.test(lower);
  const hasEducationHeading =
    params.language === "af-ZA"
      ? /(opvoeding|kwalifikasies|opleiding|education)/i.test(lower)
      : /(education|qualifications|academic)/i.test(lower);
  const hasSkillsHeading =
    params.language === "af-ZA"
      ? /(vaardighede|skills|bevoegdhede)/i.test(lower)
      : /(skills|competencies|tools)/i.test(lower);
  const hasQuantifiedMetric = /\b\d+(?:%|\+|k|m|x)?\b/i.test(cv);

  const checks: AtsCheckItem[] = [
    {
      id: "contact_email",
      label: "Contact email present",
      passed: hasEmail,
      weight: 10,
      detail: hasEmail ? "Email address detected." : "Add a clear email address.",
    },
    {
      id: "contact_phone",
      label: "Phone number present",
      passed: hasPhone,
      weight: 10,
      detail: hasPhone ? "Phone number detected." : "Add a reachable phone number.",
    },
    {
      id: "word_count_range",
      label: "Readable CV length (150–1200 words)",
      passed: wordCount >= 150 && wordCount <= 1200,
      weight: 15,
      detail: `Detected ${wordCount} words.`,
    },
    {
      id: "experience_section",
      label: "Experience section heading",
      passed: hasExperienceHeading,
      weight: 15,
      detail: hasExperienceHeading
        ? "Experience heading found."
        : "Use a standard Experience / Werkervaring heading.",
    },
    {
      id: "education_section",
      label: "Education / Qualifications heading",
      passed: hasEducationHeading,
      weight: 10,
      detail: hasEducationHeading
        ? "Education heading found."
        : "Use a standard Education / Kwalifikasies heading.",
    },
    {
      id: "skills_section",
      label: "Skills section heading",
      passed: hasSkillsHeading,
      weight: 10,
      detail: hasSkillsHeading
        ? "Skills heading found."
        : "Add a dedicated Skills / Vaardighede section.",
    },
    {
      id: "quantified_impact",
      label: "Quantified achievements or figures",
      passed: hasQuantifiedMetric,
      weight: 10,
      detail: hasQuantifiedMetric
        ? "Numeric figures detected."
        : "Include measurable results (e.g. %, revenue, volume).",
    },
  ];

  const jdKeywords = params.jobDescription
    ? extractKeywords(params.jobDescription)
    : [];
  const matchedKeywords = jdKeywords.filter((kw) => lower.includes(kw));
  const missingKeywords = jdKeywords.filter((kw) => !lower.includes(kw));

  const keywordPassed =
    jdKeywords.length === 0 ? true : matchedKeywords.length / jdKeywords.length >= 0.5;
  checks.push({
    id: "keyword_alignment",
    label: "Job description keyword alignment",
    passed: keywordPassed,
    weight: 20,
    detail:
      jdKeywords.length === 0
        ? "No job description provided; full base check applied."
        : `${matchedKeywords.length}/${jdKeywords.length} top keywords matched.`,
  });

  const earned = checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0);

  return {
    score: Math.min(100, Math.max(0, earned)),
    checks,
    matchedKeywords,
    missingKeywords,
    disclaimer:
      "Transparent structural checklist only. Does not represent any employer's proprietary ATS score or guarantee employment.",
  };
}

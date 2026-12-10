# AnywherePC EduVault

EduVault is the shared education module inside AnywherePC. It is delivered by the existing Vite/Capacitor web client, so the same module is available in the browser, Android app, and Windows browser/desktop experience.

## Current implementation

- Authenticated archive search for approved resources.
- Authenticated live past-paper discovery through the `edu-paper-search` Edge Function and Firecrawl Search API. The finder runs institution-targeted, known-domain (where mapped), and Ghana-focused searches; merges and deduplicates results; then ranks known institutional domains, Ghanaian education domains, course-code/subject matches, and examination wording ahead of general third-party pages. Partial results are retained if one search route fails. Results remain source-linked discovery leads and are never automatically labelled authentic or redistributed.
- Metadata for institution, country, institution type, programme/class, level, course/subject, academic year, semester, examination type, and resource category.
- Authenticated submissions of permitted PDFs, Word documents, PowerPoint files, JPGs, PNGs, or HTTPS source links (30 MB maximum for uploads).
- New submissions are private and start with status `pending`. They do not appear in the shared archive until an authorised reviewer approves them.
- Private Supabase Storage bucket `edu-vault`; resource files are not anonymously accessible.
- Authenticated Edge Function `edu-ai-tutor` supports Google Gemini (preferred when configured) and the OpenAI Responses API. It checks the caller's Supabase user session and never exposes provider API keys to the browser.
- AI tutor instructions explicitly distinguish generated practice from genuine historical examination papers.

## Required live past-paper search secret

The `edu-paper-search` Edge Function is deployed with JWT verification enabled. To activate live web discovery, add `FIRECRAWL_API_KEY` under Supabase Project Settings / Edge Functions / Secrets. Keep this key server-side; never add it to Vite variables, GitHub source, Android assets, or browser code. The finder returns at most eight HTTPS source links, displays source classification and relevance evidence, and marks every result unverified. Known-domain mappings currently include TaTU, University of Ghana, Accra Technical University, GCTU, Ho Technical University, Kumasi Technical University, UCC and KNUST. A domain match is only a candidate signal, not proof that a document is authentic or authorised. Firecrawl search is usage-metered; review the provider's current plan and credit limits before enabling it for all students. If the secret is absent or quota is exhausted, the local approved archive and official library links continue to work.

## Required AI secret

The Edge Function is deployed, but live AI answers require a provider key stored as a Supabase Edge Function secret. The intended no-paid-API setup is Google AI Studio Gemini:

1. Open the Supabase project dashboard.
2. Go to Edge Functions / Secrets.
3. Add `GEMINI_API_KEY` with a Google AI Studio API key.
4. The default model is `gemini-3.5-flash`. Optionally set `GEMINI_MODEL` to another model available to that key. If using OpenAI instead, add `OPENAI_API_KEY` and optionally set `EDU_AI_MODEL`.

Never put this key in Vite environment variables, GitHub source, Android assets, or browser code. The AI tutor returns a clear configuration message until at least one provider secret exists. No API key is shipped in the repository or Android app. Free-tier availability and quotas are controlled by the provider and may change; never promise unlimited usage.

## Resource review

A reviewer with appropriate database administration access should inspect a pending row in `public.edu_resources` before approving it. Approval should only be given after checking the source, rights to share, and that the paper is not leaked, confidential, or currently restricted.

To approve a reviewed resource, an authorised administrator can update:
- `status = 'approved'`
- `verified_by = <reviewer's auth user UUID>`
- `verified_at = now()`

To reject a submission, set `status = 'rejected'`. Do not give ordinary student accounts permission to change review status.

## Important rollout notes

- The database schema, RLS policies, private bucket, and AI Edge Function are provisioned in the AnywherePC Supabase project.
- The archive starts empty. Public search engines and student submissions do not automatically grant rights to republish documents; seed the archive only with authorised/publicly shareable sources.
- The current release supports metadata search, private file upload/download, source-linked live web discovery, and text-based AI tutoring. Automated institutional repository crawling, OCR of uploaded scans, AI marking of complete PDF papers, institution partnerships, moderation dashboard, quotas, and billing are future phases.
- Do not label AI-generated practice material as a real past examination paper.


## Ghana Colleges of Education and colleges

- The live finder includes a searchable quick-pick directory of Ghana Colleges of Education. Selecting a college fills the institution field and searches for its examination papers and course resources inside EduVault's search workflow.
- The contribution form distinguishes Colleges of Education, general colleges, nursing/midwifery/health training colleges, and colleges of agriculture.
- College searches use institution-specific query variants even when no official domain mapping is available. Domains are not invented or treated as official without evidence.
- The directory seed follows the Ministry of Education 2026 Programme-Based Budget Estimates list of 49 public Colleges of Education and adds other named institutions found in official college/admissions references. It is a discovery directory, not an accreditation register.
- Reference: Ministry of Education, 2026 Budget Estimates, Colleges of Education list, page 78; official University of Ghana College of Education affiliate-colleges page; Colleges of Education admissions requirements.

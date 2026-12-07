# AnywherePC EduVault

EduVault is the shared education module inside AnywherePC. It is delivered by the existing Vite/Capacitor web client, so the same module is available in the browser, Android app, and Windows browser/desktop experience.

## Current implementation

- Authenticated archive search for approved resources.
- Metadata for institution, country, institution type, programme/class, level, course/subject, academic year, semester, examination type, and resource category.
- Authenticated submissions of permitted PDFs, Word documents, PowerPoint files, JPGs, PNGs, or HTTPS source links (30 MB maximum for uploads).
- New submissions are private and start with status `pending`. They do not appear in the shared archive until an authorised reviewer approves them.
- Private Supabase Storage bucket `edu-vault`; resource files are not anonymously accessible.
- Authenticated Edge Function `edu-ai-tutor` supports Google Gemini (preferred when configured) and the OpenAI Responses API. It checks the caller's Supabase user session and never exposes provider API keys to the browser.
- AI tutor instructions explicitly distinguish generated practice from genuine historical examination papers.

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
- The first release supports metadata search, private file upload/download, and text-based AI tutoring. Automated web crawling, OCR of uploaded scans, AI marking of complete PDF papers, institution partnerships, moderation dashboard, quotas, and billing are future phases.
- Do not label AI-generated practice material as a real past examination paper.

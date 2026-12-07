# AnywherePC EduVault

EduVault is the shared education module inside AnywherePC. It is delivered by the existing Vite/Capacitor web client, so the same module is available in the browser, Android app, and Windows browser/desktop experience.

## Current implementation

- Authenticated archive search for approved resources.
- Metadata for institution, country, institution type, programme/class, level, course/subject, academic year, semester, examination type, and resource category.
- Authenticated submissions of permitted PDFs, Word documents, PowerPoint files, JPGs, PNGs, or HTTPS source links (30 MB maximum for uploads).
- New submissions are private and start with status `pending`. They do not appear in the shared archive until an authorised reviewer approves them.
- Private Supabase Storage bucket `edu-vault`; resource files are not anonymously accessible.
- Authenticated Edge Function `edu-ai-tutor` uses the OpenAI Responses API. It checks the caller's Supabase user session and never exposes the AI API key to the browser.
- AI tutor instructions explicitly distinguish generated practice from genuine historical examination papers.

## Required AI secret

The Edge Function is deployed, but live AI answers require an OpenAI API key stored as a Supabase Edge Function secret:

1. Open the Supabase project dashboard.
2. Go to Edge Functions / Secrets.
3. Add `OPENAI_API_KEY` with the server-side API key.
4. Optionally add `EDU_AI_MODEL` to override the default model (`gpt-6.2-astra`).

Never put this key in Vite environment variables, GitHub source, Android assets, or browser code. The AI tutor returns a clear configuration message until the secret exists.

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

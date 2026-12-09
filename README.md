# CCMS — Coaching Center Management System

Complete system for **Contest Coaching / কনটেস্ট কোচিং** — University Admission Coaching, Rajshahi (University Branch, Binodpur Bazar, Rajshahi University). Content verified from https://contestcoaching.com/ on 2026-12-09. Helpline: 01717138281, 01723237904. Email: contest.coaching@gmail.com.

- Phase 1: public homepage. Phase 2: Supabase schema, login, roles, RLS.
- Phase 3: admin dashboard, admission form + approve/reject, students, teachers.
- Phase 4: courses & batches CRUD, class routine.
- Phase 5: attendance, exams & results.
- Phase 6: fees (manual cash/bKash/Nagad only, no gateway), receipts.
- Phase 7: study materials, notices, reports.
- Phase 8: Framer Motion polish, Bengali/English toggle, CMS settings.
- NEW: daily quiz — create, take once per day with timer + auto-submit, instant score, daily & overall leaderboard.

Local: copy `.env.example` to `.env`, fill the two values, then `npm install` and `npm run dev`.
Without Supabase configured the site runs in demo mode (sample data in localStorage).
Deploy: GitHub -> Vercel (add the same two env vars). Never use a service_role key in this project.
Full Bengali guide: `DEPLOY_BN.md`. SQL order: `supabase/migrations/001_core_schema.sql`, then `002_quiz_schema.sql`, then `003_operations_schema.sql`, then `supabase/seed.sql`.

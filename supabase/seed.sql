-- Optional SAMPLE data. Run after 001_core_schema.sql.
-- WARNING: these are SAMPLE courses only. The live Contest Coaching site
-- published no course names or fees (its course list showed a network error),
-- so these names/fees are placeholders. The owner MUST replace them with the
-- real Contest course names, fees, classes and exams before going live.
-- Delete these rows in Supabase Table Editor, or delete them from the
-- Courses page in the admin panel, and add the real courses there.
insert into public.courses (slug,title_bn,title_en,category,description,fee,discounted_fee,total_classes,total_exams,mode,is_published) values
('ssc-science','এসএসসি সায়েন্স ফুল কোর্স','SSC Science Full Course','SSC','এসএসসি বিজ্ঞান বিভাগের সম্পূর্ণ প্রস্তুতি — নিয়মিত ক্লাস, মডেল টেস্ট ও লেকচার শীট।',8000,6000,90,30,'both',true),
('hsc-science','এইচএসসি সায়েন্স ফুল কোর্স','HSC Science Full Course','HSC','এইচএসসি বিজ্ঞান বিভাগের পূর্ণাঙ্গ কোর্স — অধ্যায়ভিত্তিক ক্লাস, পরীক্ষা ও ব্যক্তিগত গাইডলাইন।',12000,9000,120,40,'both',true),
('medical-admission','মেডিকেল ভর্তি প্রস্তুতি','Medical Admission Prep','Medical Admission','মেডিকেল ভর্তি পরীক্ষার বিশেষ প্রস্তুতি — প্রশ্ন বিশ্লেষণ, মডেল টেস্ট ও এক্সপার্ট গাইডলাইন।',10000,7500,100,50,'online',true);

-- Operational reports. These queries do not change records or remove storage objects.
select t.id,t.workspace_id,w.name,t.subject,t.category,t.priority,t.status,t.created_at
from public.support_tickets t join public.workspaces w on w.id=t.workspace_id
where t.status<>'Resolved' order by t.created_at;

select r.id,r.workspace_id,r.exam_id,r.storage_path,r.created_at,
       exists(select 1 from storage.objects o where o.bucket_id='recordings' and o.name=r.storage_path) as file_present
from public.recordings r where r.upload_status='pending' order by r.created_at;

-- Unreferenced files require inspection and removal through the Storage API/dashboard, never direct SQL deletion.
select o.name,o.created_at from storage.objects o where o.bucket_id='recordings'
and not exists(select 1 from public.recordings r where r.storage_path=o.name);

-- Retention is a review policy, not automatic deletion. Holds are preserved.
select p.workspace_id,w.name,p.retention_days,p.retention_hold,
  (select count(*) from public.examinations e where e.workspace_id=p.workspace_id and e.created_at<now()-make_interval(days=>p.retention_days)) as examinations_due_for_retention_review
from public.workspace_policies p join public.workspaces w on w.id=p.workspace_id;

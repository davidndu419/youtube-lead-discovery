select kind,count(*) records,count(*) filter(where fetched <= now()-interval '29 days' and renewable) due,
count(*) filter(where fetched<=now()-interval '30 days') expired,
count(*) filter(where private.restricted(w)) forced,
(select count(*) from public.retention_policies where effective_to is null and classification is null) unclassified
from private.phase9_deadlines group by kind order by kind;
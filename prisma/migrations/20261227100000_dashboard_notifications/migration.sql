-- NOTIFY is delivered only after commit. Duplicate user IDs in one transaction
-- coalesce, including approvals that also change the remaining budget.
CREATE FUNCTION notify_dashboard_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  row_data record;
  owner_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_data := OLD;
  ELSE
    row_data := NEW;
  END IF;

  IF TG_TABLE_NAME = 'Campaign' THEN
    owner_id := row_data."creatorId";
    IF TG_OP = 'UPDATE' AND (
      NEW.status IS DISTINCT FROM OLD.status OR
      (NEW."remainingBudget" > 0) IS DISTINCT FROM (OLD."remainingBudget" > 0)
    ) THEN
      PERFORM pg_notify('clippulse_dashboard', "clipperId"::text)
      FROM "CampaignMember" WHERE "campaignId" = row_data.id;
    END IF;
  ELSE
    SELECT "creatorId" INTO owner_id FROM "Campaign" WHERE id = row_data."campaignId";
    PERFORM pg_notify('clippulse_dashboard', row_data."clipperId"::text);
  END IF;
  IF owner_id IS NOT NULL THEN
    PERFORM pg_notify('clippulse_dashboard', owner_id::text);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER notify_submission_change AFTER INSERT OR UPDATE OR DELETE ON "Submission"
FOR EACH ROW EXECUTE FUNCTION notify_dashboard_change();

CREATE TRIGGER notify_campaign_change AFTER INSERT OR UPDATE OR DELETE ON "Campaign"
FOR EACH ROW EXECUTE FUNCTION notify_dashboard_change();

CREATE TRIGGER notify_member_change AFTER INSERT OR DELETE ON "CampaignMember"
FOR EACH ROW EXECUTE FUNCTION notify_dashboard_change();

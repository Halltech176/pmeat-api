DELETE FROM "notifications"
WHERE "type" IN ('draft_cycle_overdue', 'ASSESSMENT_CYCLE_UPDATED')
   OR (
     "entity_type" = 'assessmentCycle'
     AND "title" IN ('Assessment cycle updated', 'Assessment cycle still in draft')
   );

DELETE FROM "outbox_events"
WHERE "type" = 'NOTIFICATION_DELIVERY'
  AND "status" IN ('PENDING', 'FAILED')
  AND (
    "payload"->>'type' IN ('draft_cycle_overdue', 'ASSESSMENT_CYCLE_UPDATED')
    OR "payload"->>'title' IN ('Assessment cycle updated', 'Assessment cycle still in draft')
  );

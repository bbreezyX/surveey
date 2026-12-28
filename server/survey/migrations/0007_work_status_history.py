from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('survey', '0006_repair')]
    operations = [
        # Stages and repair kind only: the reasons, notes and actors in the audit log stay private.
        # REPLACE lets the text target match the point id on PostgreSQL and on the SQLite test database.
        migrations.RunSQL(
            """CREATE VIEW delivery_work_status_events AS
               SELECT e.id, p.id AS point_id,
                      CASE WHEN e.action LIKE 'finding.%' THEN 'finding' ELSE 'repair' END AS status,
                      e."after"->'stages' AS stages, e."after"->>'kind' AS kind, e.created_at
               FROM survey_auditevent e
               JOIN survey_point p ON REPLACE(CAST(p.id AS text), '-', '') = REPLACE(e.target, '-', '')
               WHERE (e.action LIKE 'finding.%' OR e.action LIKE 'repair.%')
                 AND NOT p.archived AND p.state->>'status' <> 'Cadangan'""",
            reverse_sql='DROP VIEW delivery_work_status_events',
        ),
    ]

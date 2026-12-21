from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('survey', '0004_finding')]
    operations = [
        migrations.RunSQL(
            """CREATE VIEW delivery_finding_stages AS
               SELECT f.point_id, f.stages
               FROM survey_finding f JOIN survey_point p ON p.id = f.point_id
               WHERE NOT p.archived AND p.state->>'status' <> 'Cadangan'""",
            reverse_sql='DROP VIEW delivery_finding_stages',
        ),
    ]

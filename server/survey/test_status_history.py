import datetime
import json

from django.test import RequestFactory, TestCase

from delivery.models import ActivePublication, Publication
from delivery.views import points
from .models import Account, AuditEvent, Point

WIB = datetime.timezone(datetime.timedelta(hours=7))


class StatusHistoryTests(TestCase):
    def setUp(self):
        self.actor = Account.objects.create(username='owner', role='owner')
        self.a, self.b, self.reserve = [Point.objects.create(nomor=n, state={'status': s})
                                        for n, s in (('A', ''), ('B', ''), ('C', 'Cadangan'))]
        published = {'features': [{'properties': {'fid': str(p.pk)}} for p in (self.a, self.b)]}
        pub = Publication.objects.create(geojson=published, checksum='a' * 64)
        ActivePublication.objects.update_or_create(pk=1, defaults={'publication': pub})

    def log(self, action, point, after, *when):
        event = AuditEvent.objects.create(actor=self.actor, action=action, target=str(point.pk), after=after, reason='rahasia')
        AuditEvent.objects.filter(pk=event.pk).update(created_at=datetime.datetime(*when, tzinfo=WIB))

    def at(self, day):
        response = points(RequestFactory().get('/data/points.geojson', {'at': day}))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['X-Status-At'], day)
        self.assertNotIn(b'rahasia', response.content)
        rows = [f['properties'] for f in json.loads(response.content)['features']]
        return [(r.get('TahapTemuan'), r.get('PerluPerbaikan')) for r in rows]

    def test_each_day_keeps_the_statuses_it_ended_with(self):
        self.log('finding.opened', self.a, {'stages': [2, 3, 4], 'reason': 'rahasia'}, 2026, 12, 21, 11, 0)
        self.log('finding.adjusted', self.a, {'stages': [1, 2]}, 2026, 12, 21, 23, 59, 59)
        self.log('repair.opened', self.b, {'kind': 'Tiang'}, 2026, 12, 22, 0, 0)
        self.log('finding.resolved', self.a, {'stages': [2]}, 2026, 12, 23, 9, 0)
        self.log('finding.resolved', self.a, None, 2026, 12, 24, 9, 0)
        self.log('repair.resolved', self.b, None, 2026, 12, 24, 9, 0)
        self.log('finding.opened', self.reserve, {'stages': [1]}, 2026, 12, 20, 9, 0)
        self.assertEqual(self.at('2026-12-20'), [(None, None), (None, None)])
        self.assertEqual(self.at('2026-12-21'), [([1, 2], None), (None, None)])
        self.assertEqual(self.at('2026-12-22'), [([1, 2], None), (None, 'Tiang')])
        self.assertEqual(self.at('2026-12-23'), [([2], None), (None, 'Tiang')])
        self.assertEqual(self.at('2026-12-24'), [(None, None), (None, None)])

    def test_undated_feed_is_unmarked_and_bad_dates_are_refused(self):
        factory = RequestFactory()
        self.assertFalse(points(factory.get('/data/points.geojson')).has_header('X-Status-At'))
        for value in ('', 'kemarin', '2026-02-30', '9999-12-31'):
            self.assertEqual(points(factory.get('/data/points.geojson', {'at': value})).status_code, 400)

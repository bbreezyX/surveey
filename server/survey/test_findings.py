from datetime import timedelta

from django.test import TestCase, override_settings
from django.utils import timezone

from .domain import Problem
from .models import Account, AuditEvent, Finding, Point
from .services import change_findings


class FindingTests(TestCase):
    def setUp(self):
        self.actor = Account.objects.create(username='test', role='publisher')
        self.points = [Point.objects.create(nomor=str(n), state={'status': ''}) for n in range(30)]
        self.items = [{'id': str(p.pk), 'revision': 1, 'finding': 0} for p in self.points]

    def test_batch_and_verification_keep_point_intact(self):
        change_findings(self.actor, self.items, [2, 3], 'Cor dan tiang', False)
        self.assertEqual(Finding.objects.count(), 30)
        for item in self.items:
            item['finding'] = Finding.objects.get(point_id=item['id']).pk
        with self.assertRaises(Problem):
            change_findings(self.actor, self.items, [1], 'Ulang', False)
        change_findings(self.actor, self.items, [], 'Sudah diperiksa', True)
        self.assertFalse(Finding.objects.exists())
        self.assertEqual(AuditEvent.objects.filter(action__startswith='finding.').count(), 60)
        self.assertEqual(Point.objects.filter(revision=1, state={'status': ''}).count(), 30)
        change_findings(self.actor, [dict(self.items[0], finding=0)], [1], 'Baru', False)
        with self.assertRaises(Problem):
            change_findings(self.actor, self.items[:1], [], 'Verifikasi lama', True)

    def test_verifying_one_stage_keeps_the_others_held(self):
        items = self.items[:2]
        change_findings(self.actor, items, [1, 2, 3, 4], 'Kedalaman kurang', False)
        opened = {str(f.point_id): f.pk for f in Finding.objects.all()}
        items = [dict(item, finding=opened[item['id']]) for item in items]
        change_findings(self.actor, items, [1], 'Galian sudah sesuai', True)
        self.assertEqual(list(Finding.objects.values_list('stages', 'reason')), [([2, 3, 4], 'Kedalaman kurang')] * 2)
        event = AuditEvent.objects.filter(action='finding.resolved').first()
        self.assertEqual((event.before['stages'], event.after['stages'], event.reason),
                         ([1, 2, 3, 4], [2, 3, 4], 'Galian sudah sesuai'))
        # A page loaded before this verification must not act on the stages it still shows.
        with self.assertRaises(Problem):
            change_findings(self.actor, items, [2], 'Halaman lama', True)
        current = {str(f.point_id): f.pk for f in Finding.objects.all()}
        items = [dict(item, finding=current[item['id']]) for item in items]
        change_findings(self.actor, items, [2, 3, 4], 'Semua sesuai', True)
        self.assertFalse(Finding.objects.exists())

    def test_verified_stage_must_be_flagged_on_every_point(self):
        change_findings(self.actor, self.items[:1], [1, 2], 'Uji', False)
        change_findings(self.actor, self.items[1:2], [2], 'Uji', False)
        ids = {str(f.point_id): f.pk for f in Finding.objects.all()}
        items = [dict(item, finding=ids[item['id']]) for item in self.items[:2]]
        for stages in [[1], [3], [0], [1, 1]]:
            with self.assertRaises(Problem):
                change_findings(self.actor, items, stages, 'Uji', True)
        self.assertEqual(sorted(Finding.objects.values_list('stages', flat=True)), [[1, 2], [2]])
        self.assertFalse(AuditEvent.objects.filter(action='finding.resolved').exists())

    def test_reject_invalid_or_stale_batch(self):
        for stages in [[], [True], [0], [5], [1, 1]]:
            with self.assertRaises(Problem):
                change_findings(self.actor, self.items, stages, 'Uji', False)
        self.items[-1]['revision'] = 2
        with self.assertRaises(Problem):
            change_findings(self.actor, self.items, [1], 'Uji', False)
        self.assertFalse(Finding.objects.exists())
        self.assertFalse(AuditEvent.objects.exists())
        self.actor.role = 'editor'
        with self.assertRaises(Problem):
            change_findings(self.actor, self.items[:1], [1], 'Uji', False)

    def test_public_overlay_is_read_only_and_does_not_leak_notes(self):
        import json
        from django.test import RequestFactory
        from delivery.models import Publication, ActivePublication
        from delivery.views import points

        factory = RequestFactory()
        url = '/data/points.geojson'
        published = {'type': 'FeatureCollection', 'features': [
            {'properties': {'fid': str(p.pk)}} for p in self.points[:2]
        ]}
        pub = Publication.objects.create(geojson=published, checksum='a' * 64)
        ActivePublication.objects.update_or_create(pk=1, defaults={'publication': pub})
        baseline = points(factory.head(url))
        change_findings(self.actor, self.items[:1], [2, 3], 'private reason', False)
        current = points(factory.get(url, HTTP_IF_NONE_MATCH=baseline['ETag']))
        self.assertEqual(current.status_code, 200)
        self.assertEqual(current['X-Findings-Version'], points(factory.head(url))['X-Findings-Version'])
        self.assertEqual(points(factory.post(url)).status_code, 405)
        self.assertNotIn(b'private reason', current.content)
        self.assertEqual(json.loads(current.content)['features'][0]['properties'],
                         {'fid': str(self.points[0].pk), 'TahapTemuan': [2, 3]})
        self.assertEqual(points(factory.get(url, HTTP_IF_NONE_MATCH=current['ETag'])).status_code, 304)
        self.items[0]['finding'] = Finding.objects.get().pk
        change_findings(self.actor, self.items[:1], [], 'verified', True)
        restored = points(factory.get(url, HTTP_IF_NONE_MATCH=current['ETag']))
        self.assertEqual(restored['ETag'], baseline['ETag'])
        self.assertEqual(json.loads(restored.content), published)

    def test_all_pages_and_batch_limits(self):
        from django.test import RequestFactory
        from .views import point_list_payload

        Point.objects.all().update(state={'archived': False, 'duplikat': False, 'status': ''})
        Point.objects.bulk_create([Point(nomor=f'KERINCI-SIULAK-UJI-{i:03}',
            state={'archived': False, 'duplikat': False, 'status': ''}) for i in range(1, 501)])
        request = RequestFactory().get('/admin/api/points', {'region': 'KERINCI', 'status': 'resmi'})
        request.user = self.actor
        self.assertEqual(len(point_list_payload(request)['items']), 50)
        request = RequestFactory().get('/admin/api/points', {'region': 'KERINCI', 'status': 'resmi', 'finding_list': '1'})
        request.user = self.actor
        rows = point_list_payload(request)['items']
        self.assertEqual(len(rows), 500)
        items = [dict(id=row['id'], revision=row['revision'], finding=0) for row in rows]
        with self.assertRaises(Problem):
            change_findings(self.actor, items + self.items[:1], [2], 'Uji', False)
        change_findings(self.actor, items, [2], 'Uji', False)
        self.assertEqual(Finding.objects.count(), 500)
        self.assertEqual(AuditEvent.objects.filter(action='finding.opened').count(), 500)
        self.actor.role = 'editor'
        with self.assertRaises(Problem):
            point_list_payload(request)


@override_settings(ESDM_SYNC_TOKEN='shared-test-token')
class RepairedFindingTests(TestCase):
    """energytech.id accepts a repair and closes its stage here, without a second verification."""
    url = '/admin/api/findings/repaired'

    def setUp(self):
        self.actor = Account.objects.create(username='test', role='publisher')
        self.point = Point.objects.create(nomor='KERINCI-SIULAK-UJI-001', state={'status': ''})
        self.open([1, 2])

    def open(self, stages):
        change_findings(self.actor, [{'id': str(self.point.pk), 'revision': 1, 'finding': 0}], stages, 'Kedalaman kurang', False)

    def send(self, stage, minutes=1, token='shared-test-token', **changes):
        item = {'point': str(self.point.pk), 'stage': stage,
                'captured_at': (timezone.now() + timedelta(minutes=minutes)).isoformat(), **changes}
        headers = {'HTTP_AUTHORIZATION': f'Bearer {token}'} if token else {}
        return self.client.post(self.url, {'items': [item]}, content_type='application/json', **headers)

    def test_accepted_stage_closes_and_the_others_stay_held(self):
        result = self.send(1)
        self.assertEqual((result.status_code, result.json()), (200, {'closed': [{'point': str(self.point.pk), 'stages': [1]}]}))
        self.assertEqual(list(Finding.objects.values_list('stages', 'reason')), [([2], 'Kedalaman kurang')])
        event = AuditEvent.objects.get(action='finding.resolved')
        self.assertEqual((event.actor, event.before['stages'], event.after['stages'], event.reason),
                         (None, [1, 2], [2], 'Perbaikan diterima di energytech.id'))
        # Sent again, as every later accept does: nothing changes and nothing is logged.
        self.assertEqual(self.send(1).json(), {'closed': []})
        self.assertEqual(AuditEvent.objects.filter(action='finding.resolved').count(), 1)
        # The stored finding is newer than this photo, but the Temuan itself is older.
        opened = AuditEvent.objects.get(action='finding.opened').created_at
        self.assertEqual(self.send(2, captured_at=opened.isoformat()).json()['closed'][0]['stages'], [2])
        self.assertFalse(Finding.objects.exists())
        self.assertIsNone(AuditEvent.objects.filter(action='finding.resolved').latest('pk').after)

    def test_photo_taken_before_the_finding_does_not_close_it(self):
        self.assertEqual(self.send(1, minutes=-5).json(), {'closed': []})
        self.assertEqual(Finding.objects.get().stages, [1, 2])

    def test_reopened_finding_ignores_the_earlier_repair(self):
        captured = timezone.now().isoformat()
        self.send(1, captured_at=captured)
        self.send(2, captured_at=captured)
        self.open([1])
        self.assertEqual(self.send(1, captured_at=captured).json(), {'closed': []})
        self.assertEqual(Finding.objects.get().stages, [1])

    def test_needs_the_shared_token(self):
        for token in (None, 'wrong', 'é'):
            self.assertEqual(self.send(1, token=token).status_code, 401)
        with override_settings(ESDM_SYNC_TOKEN=''):
            self.assertEqual(self.send(1, token='').status_code, 503)
        self.assertEqual(self.client.get(self.url, HTTP_AUTHORIZATION='Bearer shared-test-token').status_code, 405)
        # The token opens this one route, not the rest of the admin API.
        self.assertEqual(self.client.get('/admin/api/points', HTTP_AUTHORIZATION='Bearer shared-test-token').status_code, 401)
        self.assertEqual(Finding.objects.get().stages, [1, 2])

    def test_rejects_malformed_items(self):
        for changes in ({'stage': 5}, {'stage': True}, {'captured_at': 'kemarin'}, {'captured_at': '2027-01-02T10:00:00'},
                        {'captured_at': 7}, {'point': 'x'}, {'extra': 1}):
            self.assertEqual(self.send(**{'stage': 1, **changes}).status_code, 400, changes)
        self.assertEqual(Finding.objects.get().stages, [1, 2])

    def test_unknown_point_is_ignored(self):
        self.assertEqual(self.send(1, point='00000000-0000-4000-8000-000000000000').json(), {'closed': []})

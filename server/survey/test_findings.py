from django.test import TestCase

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

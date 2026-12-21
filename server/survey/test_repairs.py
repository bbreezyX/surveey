import json
from unittest.mock import patch

from django.test import RequestFactory, TestCase

from delivery.models import ActivePublication, Publication
from delivery.views import points
from .domain import Problem
from .models import Account, AuditEvent, Point, Repair, Finding
from .services import change_repairs


@patch('survey.services.installed_numbers', return_value={'A', 'B'})
class RepairTests(TestCase):
    def setUp(self):
        self.actor = Account.objects.create(username='owner', role='owner')
        self.units = [Point.objects.create(nomor=n, state={'status': ''}) for n in 'ABC']
        self.items = [{'id': str(p.pk), 'revision': 1, 'repair': 0} for p in self.units]

    def test_public_projection_and_stale_resolution(self, feed):
        published = {'features': [{'properties': {'fid': str(p.pk)}} for p in self.units]}
        pub = Publication.objects.create(geojson=published, checksum='a' * 64)
        ActivePublication.objects.update_or_create(pk=1, defaults={'publication': pub})
        factory = RequestFactory()
        original = points(factory.get('/'))['ETag']
        batch = self.items[:2]
        change_repairs(self.actor, batch, 'Lampu mati', 'internal', False)
        result = points(factory.get('/', HTTP_IF_NONE_MATCH=original))
        self.assertEqual(result.status_code, 200)
        self.assertNotIn(b'internal', result.content)
        self.assertEqual(json.loads(result.content)['features'][0]['properties'],
                         {'fid': batch[0]['id'], 'PerluPerbaikan': 'Lampu mati'})
        self.assertFalse(Finding.objects.exists())
        for item in batch:
            item['repair'] = Repair.objects.get(point_id=item['id']).pk
        change_repairs(self.actor, batch, '', 'Menyala', True)
        self.assertEqual(points(factory.get('/'))['ETag'], original)
        self.assertEqual(AuditEvent.objects.filter(action__startswith='repair.').count(), 4)
        change_repairs(self.actor, [dict(batch[0], repair=0)], 'Baterai', '', False)
        with self.assertRaises(Problem):
            change_repairs(self.actor, batch[:1], '', 'Lama', True)
        self.assertEqual(Repair.objects.count(), 1)
        self.assertEqual(Point.objects.filter(revision=1).count(), 3)

    def test_permissions_and_invalid_batches(self, feed):
        self.actor.role = 'editor'
        for resolve in (False, True):
            with self.assertRaises(Problem) as error:
                change_repairs(self.actor, self.items, '' if resolve else 'Lampu mati', 'test', resolve)
            self.assertEqual(error.exception.status, 403)
        feed.assert_not_called()
        self.actor.role = 'publisher'
        for batch, kind in [(self.items, 'Lampu mati'), (self.items[:1], 'invalid')]:
            with self.assertRaises(Problem):
                change_repairs(self.actor, batch, kind, '', False)
        Finding.objects.create(point=self.units[0], stages=[1], reason='Tahan')
        with self.assertRaises(Problem):
            change_repairs(self.actor, self.items[:2], 'Tiang', '', False)
        self.assertFalse(Repair.objects.exists())

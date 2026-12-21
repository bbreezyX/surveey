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

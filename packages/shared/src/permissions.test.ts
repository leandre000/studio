import { describe, expect, it } from 'vitest';
import { MFA_REQUIRED_ROLES, ROLES } from './constants.ts';
import { can, PERMISSIONS, reachOf, type Permission } from './permissions.ts';

describe('[FR-AUTH-006] permission matrix', () => {
  it('matches TDB 5.3 for every role and capability', () => {
    const matrix = Object.fromEntries(
      (Object.keys(PERMISSIONS) as Permission[]).map((permission) => [
        permission,
        ROLES.filter((role) => can([role], permission)).join(' '),
      ]),
    );
    expect(matrix).toEqual({
      'workbook.edit': 'student',
      'workbook.read_student': 'reviewer course_lead admin',
      'workbook.comment': 'reviewer course_lead',
      'evidence.upload': 'student',
      'review.decide': 'reviewer course_lead admin',
      'review.assign': 'course_lead admin',
      'peer_review.enable': 'course_lead admin',
      'peer_review.give': 'student',
      // Not rows in TDB 5.3, but asked for by FR-ENG-005.
      'pulse.read': 'student',
      'pulse.open': 'course_lead admin',
      'cohort.assign_staff': 'admin',
      'course.edit': 'course_lead admin',
      // Not a row in TDB 5.3, but asked for by FR-EVD-012.
      'resource.manage': 'reviewer course_lead admin',
      'publication.approve': 'course_lead admin',
      'portfolio.show_artifact': 'student',
      'users.manage': 'admin',
      'audit.read': 'admin',
      // Not a row in TDB 5.3, but asked for by FR-ADM-006.
      'settings.manage': 'admin',
      'analytics.read': 'reviewer course_lead admin',
      'impact.read': 'reviewer course_lead admin funder',
      'report.generate': 'course_lead admin',
      'report.release': 'admin',
      'report.download': 'course_lead admin funder',
      'live.host': 'reviewer course_lead admin',
      'live.join': 'student reviewer course_lead admin',
      'live.project': 'reviewer course_lead admin',
      'learning.use': 'reviewer course_lead admin',
      'learning.author': 'course_lead admin',
      'learning.read_completion': 'reviewer course_lead admin',
      'ai.enable': 'admin',
    });
  });

  it('gives nobody access without a role', () => {
    expect(can([], 'impact.read')).toBe(false);
  });

  it('[FR-AUTH-007] adds up the reach of several roles', () => {
    expect(reachOf(['reviewer', 'admin'], 'review.decide')).toEqual(['assigned', 'any']);
    expect(reachOf(['reviewer'], 'publication.approve')).toEqual([]);
  });

  it('[FR-AUTH-005] asks every staff role for two-step sign-in', () => {
    expect(MFA_REQUIRED_ROLES).toEqual(['reviewer', 'course_lead', 'admin']);
  });
});

import { can, type Permission, type Role } from '@studio/shared';
import {
  ChartColumn,
  Download,
  FileCheck,
  FolderOpen,
  Gauge,
  GraduationCap,
  House,
  Image,
  Inbox,
  Layers,
  LibraryBig,
  MessageCircle,
  PencilLine,
  Presentation,
  Route,
  ScrollText,
  SlidersHorizontal,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface Section {
  href: string;
  label: string;
  /** Where there is room for one word. */
  short?: string;
  caption?: string;
  icon: LucideIcon;
  /** Who sees it. The API checks again. */
  needs?: Permission;
  /** What the page says until it is built: a heading, then what will be there. */
  empty: readonly [title: string, text: string];
}

export interface Portal {
  home: string;
  name: string;
  groups: readonly { title?: string; sections: readonly Section[] }[];
}

const STUDENT: Portal = {
  home: '/studio',
  name: 'Student',
  groups: [
    {
      sections: [
        {
          href: '/studio',
          label: 'Home',
          icon: House,
          empty: [
            'Six courses, one research journey',
            'Your first course appears here once you have joined a cohort.',
          ],
        },
        {
          href: '/studio/journey',
          label: 'Journey',
          icon: Route,
          empty: [
            'Your path starts here',
            'Every section and milestone of your courses will line up along it.',
          ],
        },
        {
          href: '/studio/workbook',
          label: 'Write',
          icon: PencilLine,
          empty: ['Your first page is waiting', 'This is where you will write up your research.'],
        },
        {
          href: '/studio/evidence',
          label: 'Evidence',
          icon: Image,
          empty: ['Nothing here yet', 'Your first photo from the field belongs here.'],
        },
        {
          href: '/studio/feedback',
          label: 'Feedback',
          icon: MessageCircle,
          empty: [
            'No feedback yet',
            'Your reviewers will write to you here once you share something.',
          ],
        },
        {
          href: '/studio/portfolio',
          label: 'Portfolio',
          icon: LibraryBig,
          empty: ['Your finished work will live here', 'Papers appear once they are approved.'],
        },
      ],
    },
  ],
};

const STAFF: Portal = {
  home: '/ops',
  name: 'Staff',
  groups: [
    {
      sections: [
        {
          href: '/ops',
          label: 'Overview',
          icon: Gauge,
          empty: [
            'No cohort yet',
            'Health, response times and the review queue fill in as students start to write.',
          ],
        },
        {
          href: '/ops/queue',
          label: 'Queue',
          icon: Inbox,
          needs: 'review.decide',
          empty: ['Nothing to review', 'Work that students submit will wait here, oldest first.'],
        },
      ],
    },
    // First, because only administrators have it, and nobody scrolls to look for it.
    {
      title: 'Administration',
      sections: [
        {
          href: '/admin/users',
          label: 'People',
          icon: UserCog,
          needs: 'users.manage',
          empty: ['The people list is on its way', 'You will invite and manage people here.'],
        },
        {
          href: '/admin/audit',
          label: 'Audit log',
          icon: ScrollText,
          needs: 'audit.read',
          empty: ['The audit log is on its way', 'Who did what, and when, will be listed here.'],
        },
        {
          href: '/admin/settings',
          label: 'Studio settings',
          icon: SlidersHorizontal,
          needs: 'settings.manage',
          empty: ['Studio settings are on their way', 'You will set limits and features here.'],
        },
      ],
    },
    {
      title: 'Cohort',
      sections: [
        {
          href: '/ops/cohorts',
          label: 'Students',
          icon: Users,
          needs: 'workbook.read_student',
          empty: ['No students yet', 'The students in your cohorts will be listed here.'],
        },
        {
          href: '/ops/live',
          label: 'Live sessions',
          short: 'Live',
          icon: Presentation,
          needs: 'live.host',
          empty: ['No live sessions yet', 'You will plan and start class sessions here.'],
        },
        {
          href: '/ops/analytics',
          label: 'Analytics',
          icon: ChartColumn,
          needs: 'analytics.read',
          empty: ['Nothing to measure yet', 'Response times and output will be charted here.'],
        },
      ],
    },
    {
      title: 'Build',
      sections: [
        {
          href: '/ops/builder',
          label: 'Courses and rubrics',
          icon: Layers,
          needs: 'course.edit',
          empty: ['No courses yet', 'You will edit courses and rubrics here.'],
        },
        {
          href: '/ops/resources',
          label: 'Teaching files',
          icon: FolderOpen,
          needs: 'resource.manage',
          empty: [
            'No files yet',
            'Add slides, a handout or data, and students find it with the module.',
          ],
        },
        {
          href: '/ops/publications',
          label: 'Publications',
          icon: FileCheck,
          needs: 'publication.approve',
          empty: ['Nothing to approve', 'Finished papers will wait here for approval.'],
        },
        {
          href: '/ops/reports',
          label: 'Reports',
          icon: Download,
          needs: 'report.generate',
          empty: ['No reports yet', 'Accreditation and funder reports will be made here.'],
        },
        {
          href: '/ops/learn',
          label: 'Learning Space',
          caption: 'Staff only',
          icon: GraduationCap,
          needs: 'learning.use',
          empty: ['No lessons yet', 'Short lessons for staff will appear here.'],
        },
      ],
    },
  ],
};

const FUNDER: Portal = {
  home: '/impact',
  name: 'Impact',
  groups: [
    {
      sections: [
        {
          href: '/impact',
          label: 'Impact',
          icon: ChartColumn,
          empty: ['No results yet', 'Totals and approved portfolios will appear here.'],
        },
      ],
    },
  ],
};

/** What a phone has at the bottom. Students find the rest under "You", and staff under "More". */
const PHONE_BAR = [
  ...['/studio', '/studio/journey', '/studio/workbook', '/studio/evidence'],
  ...['/ops', '/ops/queue', '/ops/cohorts', '/ops/live'],
  '/impact',
];
export const phoneBarOf = (portal: Portal, roles: readonly Role[]) =>
  visibleGroups(portal, roles)
    .flatMap(({ sections }) => sections)
    .filter(({ href }) => PHONE_BAR.includes(href));
export const NOT_IN_PHONE_BAR = STUDENT.groups
  .flatMap(({ sections }) => sections)
  .filter(({ href }) => !PHONE_BAR.includes(href));

/** Every page of the staff, for a phone. */
export const morePageOf = ({ home }: Portal): string | undefined =>
  home === STAFF.home ? `${home}/more` : undefined;

/** The portal someone lands in. With several roles, the staff one, which shows the most. */
export function portalFor(roles: readonly Role[]): Portal {
  if (can(roles, 'learning.use')) return STAFF;
  return roles.includes('student') ? STUDENT : FUNDER;
}

export const visibleGroups = (portal: Portal, roles: readonly Role[]) =>
  portal.groups
    .map((group) => ({
      ...group,
      sections: group.sections.filter(({ needs }) => !needs || can(roles, needs)),
    }))
    .filter((group) => group.sections.length > 0);

export const settingsOf = (portal: Portal): string => `${portal.home}/settings`;

/** What is new, for everybody but funders, who are told nothing yet. */
export const newsOf = ({ home }: Portal): string | undefined =>
  home === FUNDER.home ? undefined : `${home}/notifications`;

const PORTALS = [STUDENT, STAFF, FUNDER];

export const findSection = (href: string): Section | undefined =>
  PORTALS.flatMap((portal) => portal.groups.flatMap((group) => group.sections)).find(
    (section) => section.href === href,
  );

/** The page in the menu that a page belongs to. It also decides who may open it. */
export function sectionHrefOf(href: string): string {
  if (href.startsWith('/studio/courses/')) return '/studio/journey';
  if (href.startsWith('/studio/evidence/')) return '/studio/evidence';
  if (href.startsWith('/studio/live')) return '/studio';
  if (href.startsWith('/ops/builder/')) return '/ops/builder';
  if (/^\/(ops\/learn|admin\/learning)(\/|$)/.test(href)) return '/ops/learn';
  if (href.startsWith('/ops/live/')) return '/ops/live';
  if (/^\/ops\/(cohorts|students)\//.test(href)) return '/ops/cohorts';
  return isWorkbook(href) ? '/studio/workbook' : href;
}

/** Writing fills the whole screen, without the menu. */
export const isWorkbook = (href: string): boolean => href.startsWith('/studio/workbook/');

export const isFullScreen = (href: string): boolean =>
  isWorkbook(href) || href.startsWith('/studio/live/');

export const isPortalPage = (href: string): boolean =>
  findSection(href) !== undefined ||
  PORTALS.some((portal) => [settingsOf(portal), newsOf(portal), morePageOf(portal)].includes(href));

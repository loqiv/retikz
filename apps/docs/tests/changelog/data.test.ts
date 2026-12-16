import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  changelog,
  changelogForModule,
  changelogVersionSlug,
  diagramSection,
  kernelSection,
  librarySection,
  PACKAGE_IDS,
  vizSection,
} from '@/modules/docs/data';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const Localized = z.object({ zh: z.string().min(1), en: z.string().min(1) });

const ChangeItem: z.ZodType = z.lazy(() =>
  z.object({ label: Localized, content: Localized, children: z.array(ChangeItem).optional() }),
);

const SubVersion = z.object({
  version: z.string().min(1),
  date: z.string().regex(DATE),
  summary: Localized.optional(),
  items: z.array(ChangeItem),
});

const PackageBlock = z.object({
  pkg: z.enum(PACKAGE_IDS),
  stableDate: z.string().regex(DATE).nullable().optional(),
  version: z.string().min(1),
  description: z.object({ zh: z.string().min(1).max(200), en: z.string().min(1).max(200) }),
  highlights: z.array(ChangeItem),
  subVersions: z.array(SubVersion),
});

const Release = z.object({
  minor: z.string().min(1),
  stableDate: z.string().regex(DATE).nullable(),
  packages: z.array(PackageBlock),
});

describe('变更日志数据', () => {
  it('符合 schema(含 description ≤200 / 合法 pkg / YYYY-MM-DD)', () => {
    expect(() => z.array(Release).parse(changelog)).not.toThrow();
  });

  it('里程碑非空', () => {
    expect(changelog.length).toBeGreaterThan(0);
  });

  it('Library 注册 Standard、Extension 与 Layout 独立分区', () => {
    expect(new Set(librarySection.map(section => section.id))).toEqual(new Set(['standard', 'extension', 'layout']));
    expect(librarySection.every(section => section.pages.some(page => page.id === 'introduction'))).toBe(true);
  });

  it('当前 kernel 里程碑注册详情路由', () => {
    const reference = kernelSection.find(section => section.id === 'components');
    const changelogPage = reference?.pages.find(page => page.id === 'changelog');
    const currentKernelRelease = changelogForModule('kernel', 'components')[0];

    expect(currentKernelRelease).toBeDefined();

    const currentReleaseId = changelogVersionSlug(currentKernelRelease.minor);

    expect(changelogPage?.children?.some(page => page.id === currentReleaseId)).toBe(true);
  });

  it('当前 standard 里程碑注册详情路由', () => {
    const standard = librarySection.find(section => section.id === 'standard');
    const changelogPage = standard?.pages.find(page => page.id === 'changelog');
    const currentStandardRelease = changelogForModule('library', 'standard')[0];

    expect(currentStandardRelease).toBeDefined();

    const currentReleaseId = changelogVersionSlug(currentStandardRelease.minor);

    expect(changelogPage?.children?.some(page => page.id === currentReleaseId)).toBe(true);
  });

  it('Standard alpha.2 更新日志覆盖三个发布包', () => {
    const release = changelogForModule('library', 'standard')[0];
    const packages = ['@retikz/standard', '@retikz/standard-vanilla', '@retikz/standard-react'];

    expect(release.packages.map(block => block.pkg)).toEqual(packages);

    for (const block of release.packages) {
      const alpha = block.subVersions.find(version => version.version === 'alpha.2');

      expect(alpha?.date).toBe('2026-07-30');
      expect(alpha?.summary?.zh).toBeTruthy();
      expect(alpha?.summary?.en).toBeTruthy();
      expect(alpha?.items.length).toBeGreaterThan(0);
    }
  });

  it('当前 Layout 里程碑注册详情路由并覆盖三个发布包', () => {
    const layout = librarySection.find(section => section.id === 'layout');
    const changelogPage = layout?.pages.find(page => page.id === 'changelog');
    const currentLayoutRelease = changelogForModule('library', 'layout')[0];

    expect(currentLayoutRelease).toBeDefined();
    expect(currentLayoutRelease.packages.map(block => block.pkg)).toEqual([
      '@retikz/layout',
      '@retikz/layout-vanilla',
      '@retikz/layout-react',
    ]);
    expect(changelogPage?.children?.some(page => page.id === changelogVersionSlug(currentLayoutRelease.minor))).toBe(
      true,
    );
  });

  it('Link 与 Lane 分别注册各自包族的当前里程碑', () => {
    const link = diagramSection.find(section => section.id === 'link');
    const lane = diagramSection.find(section => section.id === 'lane');
    const linkChangelogPage = link?.pages.find(page => page.id === 'changelog');
    const laneChangelogPage = lane?.pages.find(page => page.id === 'changelog');
    const linkRelease = changelogForModule('diagram', 'link')[0];
    const laneRelease = changelogForModule('diagram', 'lane')[0];

    expect(linkRelease).toBeDefined();
    expect(linkRelease.packages.map(block => block.pkg)).toEqual([
      '@retikz/link',
      '@retikz/link-react',
      '@retikz/link-vanilla',
    ]);
    expect(laneRelease).toBeDefined();
    expect(laneRelease.packages.map(block => block.pkg)).toEqual([
      '@retikz/lane',
      '@retikz/lane-react',
      '@retikz/lane-vanilla',
    ]);
    expect(linkChangelogPage?.children?.some(page => page.id === changelogVersionSlug(linkRelease.minor))).toBe(true);
    expect(laneChangelogPage?.children?.some(page => page.id === changelogVersionSlug(laneRelease.minor))).toBe(true);
  });

  it.each(['data', 'chart', 'table', 'plot'] as const)('当前 Viz %s 分区注册独立更新日志详情路由', sectionId => {
    const section = vizSection.find(entry => entry.id === sectionId);
    const changelogPage = section?.pages.find(page => page.id === 'changelog');
    const currentRelease = changelogForModule('viz', sectionId)[0];

    expect(currentRelease).toBeDefined();

    const currentReleaseId = changelogVersionSlug(currentRelease.minor);

    expect(changelogPage?.children?.some(page => page.id === currentReleaseId)).toBe(true);
  });

  it('每个里程碑的 subVersions 日期倒序', () => {
    for (const release of changelog) {
      for (const block of release.packages) {
        const dates = block.subVersions.map(s => s.date);
        const sorted = [...dates].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

        expect(dates, `${release.minor} ${block.pkg}`).toEqual(sorted);
      }
    }
  });
});

import type { Metadata } from 'next';
import { Avatar } from '../../../../../components/avatar.tsx';
import { LaterLink } from '../../../../../components/later-link.tsx';
import { Logo } from '../../../../../components/logo.tsx';
import { EvidenceStamp, VerifiedBadge } from '../../../../../components/paper.tsx';
import { Picture } from '../../../../../components/picture.tsx';
import { Scene } from '../../../../../components/scene.tsx';
import { getPublic, part } from '../../../../../lib/public-page.ts';
import { ThemeSwitch } from '../../../../../components/theme-switch.tsx';
import { monthOf, type PortfolioPage } from '../../../../../lib/publishing.ts';

interface Address {
  params: Promise<{ slug: string; token: string }>;
}
async function load({ params }: Address) {
  const { slug, token } = await params;
  return (await getPublic(`/portfolios/${part(slug)}/${part(token)}`)) as PortfolioPage;
}

export async function generateMetadata(address: Address): Promise<Metadata> {
  const { name } = await load(address);
  const description = `Checked research by ${name}, RCIL research trainee.`;
  return { title: name, description, openGraph: { type: 'profile', title: name, description } };
}

export default async function Page(address: Address) {
  const { name, papers, evidence } = await load(address);
  return (
    <>
      <header className="bg-sky relative overflow-hidden pb-[170px]">
        <Scene className="absolute inset-x-0 bottom-0 h-[220px] w-full" />
        <div className="relative mx-auto flex max-w-[1072px] flex-col gap-10 px-5 py-7">
          <div className="flex items-center justify-between gap-3">
            <Logo />
            <ThemeSwitch />
          </div>
          <div className="flex items-center gap-5">
            <Avatar name={name} large />
            <div className="min-w-0">
              <h1 className="s-display break-words">{name}</h1>
              <p className="s-body-lg">RCIL research trainee</p>
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto flex max-w-[1072px] flex-col gap-10 px-5 py-10">
        <section aria-labelledby="papers">
          <h2 id="papers" className="s-h2">
            Papers
          </h2>
          {papers.length === 0 && <p className="s-muted mt-2">No papers here yet.</p>}
          <ul className="divide-line divide-y">
            {papers.map(({ title, course, publishedAt, path }) => (
              <li key={path} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-6">
                <Picture name="publishing" size={72} />
                <div className="min-w-0 flex-[1_1_260px]">
                  <LaterLink
                    href={path}
                    className="paper-link flex min-h-12 items-center break-words"
                  >
                    {title}
                  </LaterLink>
                  <p className="s-muted">
                    Research paper, {course.title}, {monthOf(publishedAt)}
                  </p>
                </div>
                <VerifiedBadge />
              </li>
            ))}
          </ul>
        </section>
        {evidence.length > 0 && (
          <section aria-labelledby="field" className="flex flex-col gap-5">
            <h2 id="field" className="s-h2">
              From the field
            </h2>
            <ul className="grid gap-6 sm:grid-cols-2">
              {evidence.map((one, index) => (
                <li key={index} className="flex min-w-0 flex-col gap-2">
                  {one.pictureUrl && (
                    <img
                      src={one.pictureUrl}
                      alt=""
                      className="aspect-video w-full rounded-[20px] object-cover"
                    />
                  )}
                  <h3 className="font-bold break-words">{one.title}</h3>
                  <EvidenceStamp evidence={one} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}

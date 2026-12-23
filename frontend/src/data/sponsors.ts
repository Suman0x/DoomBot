export type SponsorTier = 'Premier' | 'Technology' | 'Community';

export interface SponsorPartner {
  id: string;
  name: string;
  tier: SponsorTier;
  tagline: string;
  description?: string;
  websiteUrl: string;
  ctaLabel?: string;
  highlights?: string[];
  featured?: boolean;
  logoUrl?: string;
  logoMark?: 'doombot';
}

export const SPONSOR_PARTNERS: SponsorPartner[] = [
  {
    id: 'doombot',
    name: 'DoomBot',
    tier: 'Premier',
    featured: true,
    tagline: '3D robotics combat & AI platform.',
    websiteUrl: 'https://doombot.in',
    ctaLabel: 'Visit Website',
    logoMark: 'doombot',
    highlights: ['3D Workshop', 'AI Studio', '1v1 Arena', 'Blueprints'],
  },
];

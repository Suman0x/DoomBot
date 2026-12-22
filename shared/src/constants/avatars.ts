export interface ProfileAvatarOption {
  id:
    | 'img_robot'
    | 'img_mecha'
    | 'img_hacker'
    | 'img_gamer'
    | 'img_gamer_pro'
    | 'img_assassin'
    | 'img_knight'
    | 'img_swordsman'
    | 'img_barbarian'
    | 'img_magician'
    | 'img_ghost'
    | 'img_boss'
    | 'img_pilot'
    | 'img_character'
    | 'img_otaku'
    | 'img_sailor';
  label: string;
  src: string;
}

export const PROFILE_AVATARS: readonly ProfileAvatarOption[] = [
  { id: 'img_robot', label: 'Bot', src: '/avatars/robot.png' },
  { id: 'img_mecha', label: 'Mecha', src: '/avatars/mecha.png' },
  { id: 'img_hacker', label: 'Hacker', src: '/avatars/hacker.png' },
  { id: 'img_gamer', label: 'Gamer', src: '/avatars/gamer.png' },
  { id: 'img_gamer_pro', label: 'Pro Gamer', src: '/avatars/gamer-pro.png' },
  { id: 'img_assassin', label: 'Assassin', src: '/avatars/assassin.png' },
  { id: 'img_knight', label: 'Knight', src: '/avatars/knight.png' },
  { id: 'img_swordsman', label: 'Swordsman', src: '/avatars/swordsman.png' },
  { id: 'img_barbarian', label: 'Barbarian', src: '/avatars/barbarian.png' },
  { id: 'img_magician', label: 'Magician', src: '/avatars/magician.png' },
  { id: 'img_ghost', label: 'Ghost', src: '/avatars/ghost.png' },
  { id: 'img_boss', label: 'Boss', src: '/avatars/boss.png' },
  { id: 'img_pilot', label: 'Pilot', src: '/avatars/pilot.png' },
  { id: 'img_character', label: 'Hero', src: '/avatars/character.png' },
  { id: 'img_otaku', label: 'Otaku', src: '/avatars/otaku.png' },
  { id: 'img_sailor', label: 'Sailor', src: '/avatars/sailor.png' },
] as const;

export const PROFILE_AVATAR_MAP: Record<string, ProfileAvatarOption> = Object.fromEntries(
  PROFILE_AVATARS.map((a) => [a.id, a])
);

import React, { useState } from 'react';
import { Award, CheckCircle2, Lock } from 'lucide-react';
import { ACHIEVEMENTS, RANK_THRESHOLDS, computeLevelFromXp } from '@doombot/shared';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { Badge, Button, Panel } from '../components/ui/Primitives';

export const SettingsPage: React.FC = () => {
  const { theme, toggleTheme, soundEnabled, toggleSound, soundVolume, setSoundVolume, addToast } = useUiStore();
  return (
    <div className="p-5 max-w-3xl mx-auto space-y-4">
      <h1 className="text-base font-semibold">Settings</h1>
      <Panel className="p-5 space-y-4">
        <div className="flex items-center justify-between py-2 border-b border-[var(--border-subtle)]">
          <div>
            <div className="text-sm font-medium">Interface Theme</div>
            <div className="text-xs text-[var(--text-secondary)]">Switch between Precision Dark and Clean Light themes.</div>
          </div>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            Current: {theme === 'dark' ? 'Dark' : 'Light'}
          </Button>
        </div>
        <div className="flex items-center justify-between py-2 border-b border-[var(--border-subtle)]">
          <div>
            <div className="text-sm font-medium">Web Audio Feedback</div>
            <div className="text-xs text-[var(--text-secondary)]">Play synthesized audio on snap, compile, weapons, and victory.</div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              toggleSound();
              addToast({ title: `Audio ${!soundEnabled ? 'enabled' : 'muted'}`, variant: 'default' });
            }}
          >
            {soundEnabled ? 'Enabled' : 'Muted'}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-4 py-2">
          <div>
            <div className="text-sm font-medium">Master Audio Volume</div>
            <div className="text-xs text-[var(--text-secondary)]">Adjust sound effects intensity ({Math.round(soundVolume * 100)}%).</div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(soundVolume * 100)}
            disabled={!soundEnabled}
            onChange={(e) => setSoundVolume(Number(e.target.value) / 100)}
            className="w-40 accent-[#A3E635] cursor-pointer disabled:opacity-40"
          />
        </div>
      </Panel>
    </div>
  );
};

export const ProfilePage: React.FC = () => {
  const { user, setUser } = useAuthStore();
  const { addToast } = useUiStore();
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#E4E4E7');
  const [saving, setSaving] = useState(false);

  if (!user) return null;
  const levelInfo = computeLevelFromXp(user.xp);

  const saveProfile = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/profile', { bio, avatarColor });
      setUser(data.user);
      addToast({ title: 'Profile updated', variant: 'success' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 max-w-5xl mx-auto space-y-4">
      <Panel className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className="h-12 w-12 rounded-full flex items-center justify-center text-sm font-bold text-[#0A0A0B]"
            style={{ backgroundColor: avatarColor }}
          >
            {user.username.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold">@{user.username}</h1>
              <Badge tone="neutral">{user.rank}</Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Level {levelInfo.level} • {user.xp} XP • {user.email}
            </p>
          </div>
        </div>
      </Panel>

      <div className="grid md:grid-cols-2 gap-5">
        <Panel className="p-5 space-y-4">
          <h3 className="font-display font-semibold text-sm">Engineer Profile</h3>
          <div className="space-y-1.5">
            <label className="text-xs text-[var(--text-secondary)]">Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-[var(--text-secondary)]">Badge Accent</label>
            <div className="flex gap-2">
              {['#A3E635', '#60A5FA', '#FBBF24', '#F87171', '#C084FC'].map((c) => (
                <button
                  key={c}
                  onClick={() => setAvatarColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                    avatarColor === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
          </div>
          <Button variant="primary" size="sm" loading={saving} onClick={saveProfile}>
            Save Profile
          </Button>
        </Panel>

        <Panel className="p-5 space-y-3">
          <h3 className="font-display font-semibold text-sm">Engineering Rank Progression</h3>
          <div className="space-y-2">
            {RANK_THRESHOLDS.map((r) => {
              const reached = user.level >= r.minLevel;
              return (
                <div
                  key={r.title}
                  className={`flex items-center justify-between px-3 py-2 rounded border text-xs ${
                    reached ? 'border-[#A3E635]/40 bg-[#A3E635]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] opacity-60'
                  }`}
                >
                  <span className="font-medium">{r.title}</span>
                  <span className="font-mono-tech text-[11px]">LV.{r.minLevel}+</span>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <Panel className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-[var(--tone-amber)]" />
          <h3 className="font-display font-semibold text-sm">
            Achievements ({user.achievements.length}/{ACHIEVEMENTS.length})
          </h3>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ACHIEVEMENTS.map((ach) => {
            const unlocked = user.achievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-3.5 ${
                  unlocked
                    ? 'border-[#22C55E]/40 bg-[#22C55E]/10'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] opacity-75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    {unlocked ? <CheckCircle2 className="h-3.5 w-3.5 text-[var(--tone-green)]" /> : <Lock className="h-3.5 w-3.5" />}
                    {ach.title}
                  </span>
                  <span className="font-mono-tech text-[10px] font-semibold text-[var(--tone-lime)]">+{ach.xpBonus} XP</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-1">{ach.description}</p>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
};

import { describe, it, expect } from 'vitest';
import { handleLocalDemoRequest } from '../services/localDemoApi';

describe('Standalone browser API fallback', () => {
  it('registers, logs in, fetches user profile, and creates a robot', async () => {
    const reg = await handleLocalDemoRequest({
      method: 'POST',
      url: '/auth/register',
      data: JSON.stringify({
        username: 'test_pilot',
        email: 'pilot@example.com',
        password: 'password123',
      }),
    });
    expect(reg.status).toBe(201);
    expect(reg.data.token).toContain('local_tok_');
    expect(reg.data.user.username).toBe('test_pilot');

    const me = await handleLocalDemoRequest({
      method: 'GET',
      url: '/auth/me',
      headers: { Authorization: `Bearer ${reg.data.token}` },
    });
    expect(me.status).toBe(200);
    expect(me.data.user.email).toBe('pilot@example.com');

    const bot = await handleLocalDemoRequest({
      method: 'POST',
      url: '/robots',
      headers: { Authorization: `Bearer ${reg.data.token}` },
      data: JSON.stringify({ name: 'Apex Striker', chassisType: 'body_basic', components: [] }),
    });
    expect(bot.status).toBe(201);
    expect(bot.data.robot.name).toBe('Apex Striker');

    const dash = await handleLocalDemoRequest({
      method: 'GET',
      url: '/dashboard',
      headers: { Authorization: `Bearer ${reg.data.token}` },
    });
    expect(dash.status).toBe(200);
    expect(dash.data.totalRobotsCount).toBe(1);
  });
});

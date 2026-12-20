import React, { useCallback, useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { Glass, Switch, Select, Slider, Button, Spinner } from 'glisse';
import { adminApi, hasPermission } from '../../lib/adminApi';

const DIFFICULTY_ITEMS = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

export default function AiBotsView({ user, refreshNonce = 0, onToast }) {
  const [bots, setBots] = useState([]);
  const [capDrafts, setCapDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const canConfigure = hasPermission(user, 'ai.configure');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listAiBots();
      const rows = res.data || [];
      setBots(rows);
      const nextDrafts = {};
      rows.forEach((b) => {
        nextDrafts[b.name] = Number(b.maxCapPercent);
      });
      setCapDrafts(nextDrafts);
    } catch (err) {
      setError(err?.message || 'Failed to load AI bots.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  const updateBot = async (name, patch) => {
    try {
      await adminApi.updateAiBot(name, patch);
      onToast?.(`Updated ${name} configuration.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to update AI bot.');
    }
  };

  return (
    <div className="space-y-4">
      <Glass variant="regular" style={{ borderRadius: 20, padding: '14px 18px' }}>
        <p className="text-xs admin-glisse-muted">
          All <strong className="admin-glisse-heading">9 named AI bots</strong> operate through the authoritative auction engine and respect purse, squad, and overseas limits. Stats below come directly from PostgreSQL records.
        </p>
      </Glass>

      {error && (
        <Glass variant="regular" tint="#ef4444" role="alert" style={{ borderRadius: 16, padding: 12 }}>
          <span className="text-xs font-bold text-red-400">{error}</span>
        </Glass>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 gap-3">
          <Spinner aria-label="Loading AI bots" />
          <span className="text-xs admin-glisse-muted">Loading AI bots...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {bots.map((bot) => {
            const draftCap = capDrafts[bot.name] ?? Number(bot.maxCapPercent);
            const capDirty = Math.abs(draftCap - Number(bot.maxCapPercent)) > 0.001;
            return (
              <Glass key={bot.name} variant="regular" style={{ borderRadius: 22, padding: 20 }}>
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-400">
                        <Bot size={18} />
                      </div>
                      <div>
                        <div className="font-bold text-sm admin-glisse-heading">{bot.name}</div>
                        <div className="text-[11px] font-semibold text-amber-400">{bot.personalityLabel}</div>
                      </div>
                    </div>
                    {canConfigure ? (
                      <Switch
                        checked={Boolean(bot.enabled)}
                        aria-label={`Toggle ${bot.name}`}
                        onCheckedChange={(checked) => updateBot(bot.name, { enabled: checked })}
                      />
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/10 admin-glisse-muted">
                        {bot.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-xs py-2 border-y border-white/10">
                    <div>
                      <div className="font-black admin-glisse-heading">{bot.stats?.appearances || 0}</div>
                      <div className="text-[10px] admin-glisse-muted">Rooms</div>
                    </div>
                    <div>
                      <div className="font-black admin-glisse-heading">{bot.stats?.bidsPlaced || 0}</div>
                      <div className="text-[10px] admin-glisse-muted">Bids</div>
                    </div>
                    <div>
                      <div className="font-black text-amber-400">₹{Number(bot.stats?.virtualSpentCr || 0).toFixed(1)} Cr</div>
                      <div className="text-[10px] admin-glisse-muted">Won: {bot.stats?.playersWon || 0}</div>
                    </div>
                  </div>

                  {canConfigure && (
                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] admin-glisse-muted uppercase font-bold">Difficulty</span>
                        <Select
                          size="sm"
                          aria-label={`${bot.name} difficulty`}
                          items={DIFFICULTY_ITEMS}
                          value={bot.difficulty}
                          onValueChange={(val) => updateBot(bot.name, { difficulty: val })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] admin-glisse-muted uppercase font-bold">
                            Max Cap ({Math.round(draftCap * 100)}%)
                          </span>
                          {capDirty && (
                            <Button
                              size="sm"
                              variant="filled"
                              onClick={() => updateBot(bot.name, { maxCapPercent: Number(draftCap.toFixed(2)) })}
                            >
                              Save Cap
                            </Button>
                          )}
                        </div>
                        <Slider
                          aria-label={`${bot.name} max purse cap`}
                          min={0.15}
                          max={0.60}
                          step={0.01}
                          value={draftCap}
                          onValueChange={(val) =>
                            setCapDrafts((prev) => ({ ...prev, [bot.name]: val }))
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              </Glass>
            );
          })}
        </div>
      )}
    </div>
  );
}

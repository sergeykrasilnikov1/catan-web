import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../src/store/gameStore';

describe('Local Store Game Simulation', () => {
    beforeEach(() => {
        useGameStore.getState().initLobby();
    });

    it('starts a local solo game and clears lastDistribution on END_TURN', () => {
        const store = useGameStore.getState();
        const startRes = store.startLocalGame({
            players: [
                { id: 'p1', name: 'Alice', color: '#ef4444', isBot: false },
                { id: 'p2', name: 'Bob Bot', color: '#3b82f6', isBot: true, botDifficulty: 'normal' },
            ],
            randomizeTurnOrder: false,
        });

        expect(startRes.valid).toBe(true);
        const started = useGameStore.getState().gameState!;
        expect(started.status).toBe('initial_placement');
        expect(started.devCardDeckCount).toBe(25);
        expect(useGameStore.getState().localPlayerId).toBe('p1');
        expect(useGameStore.getState().awaitingDevicePass).toBe(false);

        // Force into playing phase to verify roll -> build -> end turn sequence
        useGameStore.setState({
            gameState: {
                ...started,
                status: 'playing',
                phase: 'roll',
                currentPlayerId: 'p1',
                lastDistribution: {
                    id: 'old-dist',
                    resources: [{ hexId: 0, playerId: 'p1', resource: 'wood', amount: 1 }],
                },
            },
        });

        const rollRes = useGameStore.getState().dispatchAction('p1', { type: 'ROLL_DICE' });
        expect(rollRes.valid).toBe(true);

        const afterRoll = useGameStore.getState().gameState!;
        // If 7 was rolled we need to transition out of move_robber/discard; just test END_TURN from action
        if (afterRoll.phase !== 'action') {
            useGameStore.setState({
                gameState: { ...afterRoll, phase: 'action', pendingDiscarders: [] },
            });
        }

        const endRes = useGameStore.getState().dispatchAction('p1', { type: 'END_TURN' });
        expect(endRes.valid).toBe(true);
        expect(useGameStore.getState().gameState!.lastDistribution).toBeNull();
        expect(useGameStore.getState().gameState!.currentPlayerId).toBe('p2');
    });

    it('handles BUY_DEV_CARD using local deck order', () => {
        useGameStore.getState().startLocalGame({
            players: [
                { id: 'p1', name: 'Alice', color: '#ef4444', isBot: false },
                { id: 'p2', name: 'Bob', color: '#3b82f6', isBot: false },
            ],
            settings: { gameMode: 'hotseat' },
            randomizeTurnOrder: false,
        });

        const state = useGameStore.getState().gameState!;
        const players = state.players.map((p) =>
            p.id === 'p1'
                ? { ...p, resources: { wood: 0, brick: 0, wool: 1, wheat: 1, ore: 1 } }
                : p
        );
        useGameStore.setState({
            gameState: { ...state, status: 'playing', phase: 'action', currentPlayerId: 'p1', players },
        });

        const buyRes = useGameStore.getState().dispatchAction('p1', { type: 'BUY_DEV_CARD' });
        expect(buyRes.valid).toBe(true);

        const updated = useGameStore.getState().gameState!;
        const p1 = updated.players.find((p) => p.id === 'p1')!;
        expect(p1.devCards).toHaveLength(1);
        expect(p1.devCardsBoughtThisTurn).toEqual([0]);
        expect(updated.devCardDeckCount).toBe(24);
        expect(useGameStore.getState().devCardDeckOrder).toHaveLength(24);
    });

    it('triggers awaitingDevicePass on hotseat turn switch', () => {
        useGameStore.getState().startLocalGame({
            players: [
                { id: 'p1', name: 'Alice', color: '#ef4444', isBot: false },
                { id: 'p2', name: 'Bob', color: '#3b82f6', isBot: false },
            ],
            settings: { gameMode: 'hotseat' },
            randomizeTurnOrder: false,
        });

        const state = useGameStore.getState().gameState!;
        useGameStore.setState({
            gameState: { ...state, status: 'playing', phase: 'action', currentPlayerId: 'p1' },
        });

        expect(useGameStore.getState().activeHumanPlayerId).toBe('p1');
        expect(useGameStore.getState().awaitingDevicePass).toBe(false);

        const endRes = useGameStore.getState().dispatchAction('p1', { type: 'END_TURN' });
        expect(endRes.valid).toBe(true);
        expect(useGameStore.getState().activeHumanPlayerId).toBe('p2');
        expect(useGameStore.getState().awaitingDevicePass).toBe(true);

        useGameStore.getState().confirmHotseatSwitch();
        expect(useGameStore.getState().awaitingDevicePass).toBe(false);
    });
});

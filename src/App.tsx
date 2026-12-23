import { useEffect, useState } from "react";
import { useGameStore, type LocalPlayerConfig, type GameMode } from "@/store/gameStore";
import { useSoundEffects } from "@/hooks/useSoundEffects";
import { useSound } from "@/hooks/useSound";
import { HexBoard } from "@/components/board/HexBoard";
import { PlayerScoreboard } from "@/components/game/PlayerScoreboard";
import { DiceDisplay } from "@/components/game/DiceDisplay";
import { ResourceHand } from "@/components/game/ResourceHand";
import { DevCardHand } from "@/components/game/DevCardHand";
import { BuildMenu } from "@/components/game/BuildMenu";
import { TradePanel } from "@/components/game/TradePanel";
import { GameLog } from "@/components/game/GameLog";
import { BankDisplay } from "@/components/game/BankDisplay";
import { DiscardModal } from "@/components/ui/DiscardModal";
import { DevCardModal } from "@/components/ui/DevCardModal";
import { ResourceAnimator } from "@/components/game/ResourceAnimator";
import { DebugControls } from "@/components/game/DebugControls";
import {
  DevCardType,
  GameAction,
  GameSettings,
  PLAYER_COLORS,
  ResourceInput,
  getExpansionConfig,
} from "@/lib/types";

const DEFAULT_SOLO_PLAYERS: LocalPlayerConfig[] = [
  { name: "You", color: PLAYER_COLORS[0].hex, isBot: false },
  { name: "Bot 1", color: PLAYER_COLORS[1].hex, isBot: true, botDifficulty: "normal" },
  { name: "Bot 2", color: PLAYER_COLORS[2].hex, isBot: true, botDifficulty: "normal" },
  { name: "Bot 3", color: PLAYER_COLORS[3].hex, isBot: true, botDifficulty: "normal" },
];

export default function App() {
  const {
    gameState,
    previewBoard,
    isLobby,
    gameMode,
    localPlayerId,
    activeHumanPlayerId,
    awaitingDevicePass,
    error,
    initLobby,
    shufflePreviewBoard,
    startLocalGame,
    dispatchAction,
    confirmHotseatSwitch,
    resetToLobby,
    dismissError,
  } = useGameStore();

  const { toggleMute } = useSound();

  // Lobby config state
  const [selectedMode, setSelectedMode] = useState<GameMode>("solo");
  const [expansionMode, setExpansionMode] = useState<GameSettings["expansionMode"]>("base");
  const [victoryPoints, setVictoryPoints] = useState<number>(10);
  const [players, setPlayers] = useState<LocalPlayerConfig[]>(DEFAULT_SOLO_PLAYERS);

  // Active game UI state
  const [placementMode, setPlacementMode] = useState<"road" | "settlement" | "city" | null>(null);
  const [devCardModal, setDevCardModal] = useState<DevCardType | null>(null);
  const [pendingDevCard, setPendingDevCard] = useState<"knight" | "road_building" | null>(null);
  const [roadBuildingEdge1, setRoadBuildingEdge1] = useState<number | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);

  useEffect(() => {
    initLobby();
  }, [initLobby]);

  const viewerPlayerId =
    gameMode === "hotseat"
      ? activeHumanPlayerId ?? localPlayerId ?? ""
      : localPlayerId ?? "";

  useSoundEffects(gameState, viewerPlayerId);

  // ─────────────────────────────────────────────
  // LOBBY
  // ─────────────────────────────────────────────
  if (isLobby || !gameState) {
    const maxPlayers = getExpansionConfig(expansionMode).maxPlayers;

    const handleExpansionChange = (mode: GameSettings["expansionMode"]) => {
      setExpansionMode(mode);
      shufflePreviewBoard(mode);
      const max = getExpansionConfig(mode).maxPlayers;
      if (players.length > max) {
        setPlayers(players.slice(0, max));
      }
    };

    const handleAddPlayer = () => {
      if (players.length >= maxPlayers) return;
      const usedColors = new Set(players.map((p) => p.color));
      const nextColor =
        PLAYER_COLORS.find((c) => !usedColors.has(c.hex))?.hex ??
        PLAYER_COLORS[players.length % PLAYER_COLORS.length].hex;
      const isBot = selectedMode === "solo";
      setPlayers([
        ...players,
        {
          name: isBot ? `Bot ${players.length}` : `Player ${players.length + 1}`,
          color: nextColor,
          isBot,
          botDifficulty: isBot ? "normal" : undefined,
        },
      ]);
    };

    const handleRemovePlayer = (idx: number) => {
      if (players.length <= 2) return;
      setPlayers(players.filter((_, i) => i !== idx));
    };

    const handleStart = () => {
      startLocalGame({
        players,
        settings: {
          expansionMode,
          victoryPoints,
          gameMode: selectedMode,
        },
      });
    };

    return (
      <div className="min-h-screen w-screen relative flex flex-col lg:flex-row items-center justify-center p-4 lg:p-8 gap-6 font-inter antialiased overflow-x-hidden">
        <div className="ocean-bg" />
        <div className="ocean-wave opacity-50" style={{ animationDelay: "-2s" }} />
        <div className="ocean-wave opacity-30" style={{ animationDelay: "-7s" }} />

        {error && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-red-500 text-white px-6 py-2.5 rounded-full shadow-lg font-bold z-50 flex items-center gap-3">
            <span>{error}</span>
            <button onClick={dismissError} className="text-white/80 hover:text-white">✕</button>
          </div>
        )}

        {/* Setup Card */}
        <div className="w-full max-w-lg glass-dark p-6 lg:p-8 rounded-3xl shadow-2xl border border-white/10">
          <h1 className="text-4xl font-outfit font-black text-white tracking-tight">Catan Friends</h1>
          <p className="text-sm text-white/50 mt-1 mb-6">
            Pure-browser Catan — play solo or hotseat with no server required.
          </p>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Mode</label>
                <select
                  value={selectedMode}
                  onChange={(e) => setSelectedMode(e.target.value as GameMode)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/10 bg-slate-900 text-white font-medium"
                >
                  <option value="solo">Solo (vs Bots)</option>
                  <option value="hotseat">Local Hotseat</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Victory Points</label>
                <select
                  value={victoryPoints}
                  onChange={(e) => setVictoryPoints(Number(e.target.value))}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/10 bg-slate-900 text-white font-medium"
                >
                  <option value={8}>8 VP</option>
                  <option value={10}>10 VP</option>
                  <option value={12}>12 VP</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Board Size</label>
              <select
                value={expansionMode}
                onChange={(e) => handleExpansionChange(e.target.value as GameSettings["expansionMode"])}
                className="w-full mt-1 p-2.5 rounded-xl border border-white/10 bg-slate-900 text-white font-medium"
              >
                <option value="base">Base (2–4 Players, 19 Hexes)</option>
                <option value="5-6">5–6 Player Expansion (30 Hexes)</option>
                <option value="7-8">7–8 Player Expansion (37 Hexes)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                  Players ({players.length}/{maxPlayers})
                </label>
                {players.length < maxPlayers && (
                  <button
                    onClick={handleAddPlayer}
                    className="text-xs font-bold text-blue-400 hover:text-blue-300"
                  >
                    + Add Player
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
                {players.map((p, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2 bg-black/40 border border-white/5 rounded-xl"
                  >
                    <div
                      className="w-4 h-4 rounded-full flex-shrink-0 border border-white/20"
                      style={{ backgroundColor: p.color }}
                    />
                    <input
                      value={p.name}
                      onChange={(e) =>
                        setPlayers(
                          players.map((pl, i) => (i === idx ? { ...pl, name: e.target.value } : pl))
                        )
                      }
                      maxLength={15}
                      className="flex-1 bg-transparent text-sm text-white font-medium focus:outline-none min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPlayers(
                          players.map((pl, i) =>
                            i === idx
                              ? { ...pl, isBot: !pl.isBot, botDifficulty: !pl.isBot ? "normal" : undefined }
                              : pl
                          )
                        )
                      }
                      className={`text-[10px] font-black uppercase px-2 py-1 rounded ${
                        p.isBot
                          ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      }`}
                    >
                      {p.isBot ? "Bot" : "Human"}
                    </button>
                    {players.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePlayer(idx)}
                        className="text-white/30 hover:text-red-400 px-1 text-xs"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-3 mt-2">
              <button
                type="button"
                onClick={() => shufflePreviewBoard(expansionMode)}
                className="px-4 py-3 rounded-xl font-bold text-sm text-white/80 bg-white/10 hover:bg-white/20 border border-white/10 transition-all"
              >
                Shuffle Board
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 py-3 rounded-xl font-black text-white bg-blue-600 hover:bg-blue-500 uppercase tracking-widest text-sm shadow-[0_0_20px_rgba(37,99,235,0.4)] border-b-4 border-blue-800 active:translate-y-0.5 active:border-b-0 transition-all"
              >
                Start Game
              </button>
            </div>
          </div>
        </div>

        {/* Live Board Preview */}
        {previewBoard && (
          <div className="w-full max-w-xl aspect-square flex items-center justify-center">
            <HexBoard
              gameState={{
                roomCode: "PREVIEW",
                status: "lobby",
                players: [],
                turnOrder: [],
                currentPlayerId: "",
                phase: "initial_settlement",
                initialPlacementRound: 1,
                initialPlacementIndex: 0,
                hexes: previewBoard.hexes,
                vertices: previewBoard.vertices,
                edges: previewBoard.edges,
                bank: { wood: 19, brick: 19, wool: 19, wheat: 19, ore: 19 },
                devCardDeckCount: 25,
                freeRoadsRemaining: 0,
                longestRoadPlayerId: null,
                longestRoadLength: 0,
                largestArmyPlayerId: null,
                largestArmyCount: 0,
                lastDiceRoll: null,
                lastDistribution: null,
                pendingDiscarders: [],
                pendingTradeOffer: null,
                log: [],
                winnerId: null,
                settings: {
                  boardLayout: "random",
                  victoryPoints,
                  maritimeOnly: false,
                  turnTimerSeconds: null,
                  expansionMode,
                },
                specialBuildPhaseActive: false,
                specialBuildOrder: [],
                specialBuildIndex: 0,
              }}
              myPlayerId=""
              onVertexClick={() => {}}
              onEdgeClick={() => {}}
              onHexClick={() => {}}
            />
          </div>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // ACTIVE GAME HANDLERS
  // ─────────────────────────────────────────────
  const sendAction = (action: GameAction) => {
    const actorId = viewerPlayerId || gameState.currentPlayerId;
    dispatchAction(actorId, action);
  };

  const handleVertexClick = (id: number) => {
    if (pendingDevCard === "knight") return;

    const vertex = gameState.vertices.find((v) => v.id === id);

    if (gameState.phase === "initial_settlement") {
      sendAction({ type: "PLACE_INITIAL_SETTLEMENT", vertexId: id });
    } else if (placementMode === "settlement" || (!placementMode && !vertex?.building)) {
      sendAction({ type: "BUILD_SETTLEMENT", vertexId: id });
      setPlacementMode(null);
    } else if (placementMode === "city" || (!placementMode && vertex?.building?.type === "settlement")) {
      sendAction({ type: "BUILD_CITY", vertexId: id });
      setPlacementMode(null);
    }
  };

  const handleEdgeClick = (id: number) => {
    if (pendingDevCard === "knight") return;

    if (gameState.phase === "initial_road") {
      sendAction({ type: "PLACE_INITIAL_ROAD", edgeId: id });
      return;
    }

    if (pendingDevCard === "road_building") {
      if (roadBuildingEdge1 === null) {
        const res = dispatchAction(viewerPlayerId || gameState.currentPlayerId, {
          type: "BUILD_ROAD",
          edgeId: id,
        });
        if (res.valid) setRoadBuildingEdge1(id);
      } else {
        const res = dispatchAction(viewerPlayerId || gameState.currentPlayerId, {
          type: "BUILD_ROAD",
          edgeId: id,
        });
        if (res.valid) {
          setPendingDevCard(null);
          setRoadBuildingEdge1(null);
        }
      }
      return;
    }

    if (placementMode === "road" || !placementMode) {
      sendAction({ type: "BUILD_ROAD", edgeId: id });
      setPlacementMode(null);
    }
  };

  const handleHexClick = (id: number) => {
    if (gameState.phase === "move_robber" || pendingDevCard === "knight") {
      const candidates = gameState.vertices
        .filter((v) => v.adjacentHexIds.includes(id) && v.building && v.building.playerId !== viewerPlayerId)
        .map((v) => v.building!.playerId);
      const targetId =
        candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : undefined;

      if (pendingDevCard === "knight") {
        sendAction({ type: "PLAY_KNIGHT", hexId: id, stealFromPlayerId: targetId });
        setPendingDevCard(null);
      } else {
        sendAction({ type: "MOVE_ROBBER", hexId: id, stealFromPlayerId: targetId });
      }
    }
  };

  const handleDevCardConfirm = (action: GameAction) => {
    setDevCardModal(null);
    if (action.type === "PLAY_KNIGHT") {
      setPendingDevCard("knight");
    } else if (action.type === "PLAY_ROAD_BUILDING") {
      const res = dispatchAction(viewerPlayerId || gameState.currentPlayerId, action);
      if (res.valid) {
        setPendingDevCard("road_building");
        setRoadBuildingEdge1(null);
      }
    } else {
      sendAction(action);
    }
  };

  const handleDiscard = (cards: ResourceInput) => {
    sendAction({ type: "DISCARD_CARDS", cards });
  };

  const getBoardHint = () => {
    if (pendingDevCard === "knight") return "Click a hex to place the Robber";
    if (pendingDevCard === "road_building") {
      return roadBuildingEdge1 === null
        ? "Click an edge to place Road 1"
        : "Click an edge to place Road 2";
    }
    if (placementMode) return `Click to place a ${placementMode}`;
    return null;
  };

  const boardHint = getBoardHint();
  const activePlayerObj = gameState.players.find((p) => p.id === viewerPlayerId);

  return (
    <div className="h-screen w-screen relative flex p-2 lg:p-4 gap-4 flex-col lg:flex-row font-inter antialiased overflow-hidden">
      <div className="ocean-bg" />
      <div className="ocean-wave opacity-50" style={{ animationDelay: "-2s" }} />
      <div className="ocean-wave opacity-30" style={{ animationDelay: "-7s" }} />
      <div className="ocean-wave opacity-20" style={{ animationDelay: "-12s" }} />

      {/* Error Toast */}
      {error && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-red-500 text-white px-6 py-3 rounded-full shadow-lg font-bold z-50 flex items-center gap-3">
          <span>{error}</span>
          <button onClick={dismissError} className="text-white/80 hover:text-white">✕</button>
        </div>
      )}

      {/* Hotseat Device-Pass Overlay */}
      {awaitingDevicePass && activePlayerObj && gameState.status !== "finished" && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center backdrop-blur-md">
          <div className="glass-dark p-10 rounded-3xl border border-white/10 text-center max-w-md w-full mx-4 shadow-2xl">
            <div
              className="w-14 h-14 rounded-full mx-auto mb-4 border-4 border-white/30"
              style={{ backgroundColor: activePlayerObj.color }}
            />
            <p className="text-xs font-black uppercase tracking-widest text-white/40 mb-2">
              Pass the Device
            </p>
            <h2 className="text-3xl font-outfit font-black text-white mb-6">
              {activePlayerObj.name}'s Turn
            </h2>
            <button
              onClick={confirmHotseatSwitch}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-black uppercase tracking-widest rounded-xl shadow-lg"
            >
              I'm Ready
            </button>
          </div>
        </div>
      )}

      {/* Win Screen */}
      {gameState.status === "finished" && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center backdrop-blur-sm">
          <div className="bg-white p-12 rounded-2xl flex flex-col items-center gap-6 shadow-2xl">
            <div className="text-8xl">👑</div>
            <h2 className="text-4xl font-black text-slate-800 text-center">
              {gameState.players.find((p) => p.id === gameState.winnerId)?.name} wins!
            </h2>
            <button
              onClick={resetToLobby}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      )}

      {/* Discard Modal */}
      {gameState.pendingDiscarders.includes(viewerPlayerId) && (
        <DiscardModal state={gameState} myPlayerId={viewerPlayerId} onDiscard={handleDiscard} />
      )}

      {/* Dev Card Modal */}
      <DevCardModal
        cardType={devCardModal}
        state={gameState}
        myPlayerId={viewerPlayerId}
        onSetPendingCard={(card) => {
          setPendingDevCard(card);
          setDevCardModal(null);
        }}
        onConfirm={handleDevCardConfirm}
        onClose={() => setDevCardModal(null)}
      />

      {/* Board Hint Banner */}
      {boardHint && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 bg-purple-600 text-white px-6 py-2 rounded-full shadow-lg font-bold text-sm flex items-center gap-2">
          {boardHint}
          <button
            onClick={() => {
              setPendingDevCard(null);
              setPlacementMode(null);
            }}
            className="ml-2 text-purple-200 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      <ResourceAnimator state={gameState} />

      {/* Main Board Column */}
      <div className="flex-[3] flex flex-col min-w-0 overflow-hidden h-full">
        {/* Status Bar */}
        <div className="glass-dark p-3 lg:p-4 rounded-2xl shadow-xl border border-white/5 mb-2 flex-shrink-0 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <button
              onClick={resetToLobby}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-white/60 hover:text-white transition-colors"
            >
              ← Lobby
            </button>
            <div className="w-[1px] h-6 bg-white/10" />
            <button
              onClick={() => {
                const m = toggleMute();
                setSoundMuted(m);
              }}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors text-white/40 hover:text-white/70"
              title={soundMuted ? "Unmute sounds" : "Mute sounds"}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                {soundMuted ? (
                  <>
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </>
                ) : (
                  <>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </>
                )}
              </svg>
            </button>
            <div className="w-[1px] h-6 bg-white/10" />
            <div className="flex flex-col">
              <span className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-0.5">
                Phase
              </span>
              <span className="font-outfit font-black text-lg text-white/80 leading-none">
                {gameState.phase === "special_building"
                  ? "SPECIAL BUILD"
                  : gameState.phase.replace(/_/g, " ").toUpperCase()}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {(() => {
              const isSpecialBuilder =
                gameState.phase === "special_building" &&
                gameState.specialBuildPhaseActive &&
                gameState.specialBuildOrder[gameState.specialBuildIndex] === viewerPlayerId;
              const isMyRegularTurn =
                gameState.currentPlayerId === viewerPlayerId &&
                gameState.phase !== "special_building";

              if (isSpecialBuilder) {
                return (
                  <div className="flex items-center gap-2.5 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/20">
                    <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" />
                    <span className="font-outfit font-black text-[12px] text-amber-400 tracking-wide">
                      YOUR SPECIAL BUILD
                    </span>
                  </div>
                );
              }
              if (isMyRegularTurn) {
                return (
                  <div className="flex items-center gap-2.5 bg-green-500/10 px-3 py-1.5 rounded-xl border border-green-500/20">
                    <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                    <span className="font-outfit font-black text-[12px] text-green-400 tracking-wide">
                      YOUR TURN
                    </span>
                  </div>
                );
              }
              const turnName =
                gameState.phase === "special_building" && gameState.specialBuildPhaseActive
                  ? gameState.players.find(
                      (p) => p.id === gameState.specialBuildOrder[gameState.specialBuildIndex]
                    )?.name
                  : gameState.players.find((p) => p.id === gameState.currentPlayerId)?.name;
              return (
                <div className="flex flex-col items-end">
                  <span className="text-[9px] font-black text-white/20 uppercase tracking-widest mb-0.5">
                    Turn
                  </span>
                  <span className="font-outfit font-black text-[14px] text-white/60 tracking-tight">
                    {turnName?.toUpperCase()}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Board */}
        <div className="flex-[4] relative flex items-center justify-center min-h-0 overflow-hidden text-center w-full">
          <HexBoard
            gameState={gameState}
            myPlayerId={viewerPlayerId}
            onVertexClick={handleVertexClick}
            onEdgeClick={handleEdgeClick}
            onHexClick={handleHexClick}
          />
        </div>

        {/* Bottom Bar */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-3 gap-8 bg-black/40 backdrop-blur-xl border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
          <div className="flex-1 flex items-center gap-6">
            <div className="flex-shrink-0">
              <TradePanel state={gameState} myPlayerId={viewerPlayerId} onDispatch={sendAction} />
            </div>
            <div className="h-10 w-[1px] bg-white/10 hidden lg:block" />
            <div className="flex-shrink-0">
              <ResourceHand state={gameState} myPlayerId={viewerPlayerId} />
            </div>
            <div className="h-10 w-[1px] bg-white/10 hidden lg:block" />
            <div className="flex-1 max-w-2xl">
              <DevCardHand
                state={gameState}
                myPlayerId={viewerPlayerId}
                onPlayDevCard={(type) => setDevCardModal(type)}
              />
            </div>
          </div>

          <div className="flex-shrink-0 flex items-center gap-4">
            <DiceDisplay
              state={gameState}
              myPlayerId={viewerPlayerId}
              onRoll={() => sendAction({ type: "ROLL_DICE" })}
            />
            {gameState.currentPlayerId === viewerPlayerId && gameState.phase === "action" && (
              <button
                onClick={() => sendAction({ type: "END_TURN" })}
                className="px-8 py-3 bg-red-600 hover:bg-red-500 text-white font-outfit font-black text-sm rounded-2xl transition-all border-b-4 border-red-800 active:border-b-0 active:translate-y-1 shadow-[0_0_20px_rgba(220,38,38,0.4)] uppercase tracking-widest"
              >
                End Turn
              </button>
            )}
            {gameState.phase === "special_building" &&
              gameState.specialBuildPhaseActive &&
              gameState.specialBuildOrder[gameState.specialBuildIndex] === viewerPlayerId && (
                <button
                  onClick={() => sendAction({ type: "PASS_SPECIAL_BUILD" })}
                  className="px-8 py-3 bg-amber-600 hover:bg-amber-500 text-white font-outfit font-black text-sm rounded-2xl transition-all border-b-4 border-amber-800 active:border-b-0 active:translate-y-1 shadow-[0_0_20px_rgba(245,158,11,0.4)] uppercase tracking-widest"
                >
                  Pass / Done
                </button>
              )}
          </div>
        </div>
      </div>

      {/* Right Sidebar */}
      <div className="flex-1 w-full flex-shrink-0 flex flex-col gap-3 overflow-hidden max-h-full pr-1">
        <div className="flex-1 flex flex-col min-h-0">
          <GameLog log={gameState.log} players={gameState.players} />
        </div>
        <div className="flex-shrink-0">
          <PlayerScoreboard state={gameState} myPlayerId={viewerPlayerId} />
        </div>
        <div className="flex-shrink-0">
          <BankDisplay state={gameState} />
        </div>
        <div className="flex-shrink-0 overflow-y-auto min-h-0">
          <BuildMenu
            state={gameState}
            myPlayerId={viewerPlayerId}
            onDispatch={sendAction}
            onSetPlacementMode={setPlacementMode}
            placementMode={placementMode}
          />
        </div>
        <button
          onClick={() => setShowDebug(!showDebug)}
          className="mt-auto flex-shrink-0 opacity-20 hover:opacity-100 transition-opacity text-[10px] text-white/50 uppercase tracking-widest font-black py-2"
        >
          {showDebug ? "Hide Admin" : "Show Admin"}
        </button>
        {showDebug && (
          <div className="flex-shrink-0">
            <DebugControls state={gameState} onDispatch={sendAction} />
          </div>
        )}
      </div>
    </div>
  );
}

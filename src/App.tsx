import { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Volume2,
  VolumeX,
  HelpCircle,
  ArrowLeft,
  X,
  Bot,
  Trophy,
  Wrench,
  AlertCircle,
  MessageSquare,
  Wifi,
  WifiOff,
  Loader2,
  Check,
  Copy,
  Info,
  Users,
} from "lucide-react";
import { useGameStore, type LocalGameConfig } from "@/store/gameStore";
import { useAiTurn } from "@/hooks/useAiTurn";
import { useSoundEffects } from "@/hooks/useSoundEffects";
import { useSound } from "@/hooks/useSound";
import { useI18n } from "@/i18n";
import { localizeOnlineMessage } from "@/i18n/localizeOnline";
import { getPlayerResourceCount } from "@/lib/sanitize";
import { HexBoard } from "@/components/board/HexBoard";
import { LobbyView } from "@/components/lobby/LobbyView";
import { PlayerScoreboard } from "@/components/game/PlayerScoreboard";
import { DiceDisplay } from "@/components/game/DiceDisplay";
import { ResourceHand } from "@/components/game/ResourceHand";
import { DevCardHand } from "@/components/game/DevCardHand";
import { BuildMenu } from "@/components/game/BuildMenu";
import { TradePanel } from "@/components/game/TradePanel";
import { GameLog } from "@/components/game/GameLog";
import { BankDisplay } from "@/components/game/BankDisplay";
import { ResourceAnimator } from "@/components/game/ResourceAnimator";
import { DebugControls } from "@/components/game/DebugControls";
import { OnlineChatPanel } from "@/components/game/OnlineChatPanel";
import {
  MobileInfoDrawer,
  MobilePlayerStrip,
} from "@/components/game/MobileInfoDrawer";
import { LangToggle } from "@/components/ui/LangToggle";
import { DiscardModal } from "@/components/ui/DiscardModal";
import { DevCardModal } from "@/components/ui/DevCardModal";
import { RobberVictimModal } from "@/components/ui/RobberVictimModal";
import { RulesModal } from "@/components/ui/RulesModal";
import { VictoryModal } from "@/components/ui/VictoryModal";
import { HotseatCurtain } from "@/components/ui/HotseatCurtain";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DevCardType, GameAction, ResourceInput } from "@/lib/types";

interface PendingRobberSelection {
  hexId: number;
  mode: "move_robber" | "knight";
  candidatePlayerIds: string[];
}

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
    onlineRole,
    roomCode,
    connectionStatus,
    unreadChatCount,
    onlineNotice,
    initLobby,
    shufflePreviewBoard,
    startLocalGame,
    startOnlineGame,
    leaveOnlineRoom,
    dispatchAction,
    confirmHotseatSwitch,
    resetToLobby,
    dismissError,
    clearOnlineNotice,
  } = useGameStore();

  const { activeBotId } = useAiTurn();
  const { toggleMute, isMuted } = useSound();
  const { t, lang } = useI18n();

  const lastGameConfigRef = useRef<LocalGameConfig | null>(null);

  // Active game UI state
  const [placementMode, setPlacementMode] = useState<"road" | "settlement" | "city" | null>(null);
  const [devCardModal, setDevCardModal] = useState<DevCardType | null>(null);
  const [pendingDevCard, setPendingDevCard] = useState<"knight" | "road_building" | null>(null);
  const [pendingRobber, setPendingRobber] = useState<PendingRobberSelection | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showMobileInfo, setShowMobileInfo] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem("catan_sound_muted") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    initLobby();
  }, [initLobby]);

  // Auto-dismiss transient error toast after 4.5s
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => {
      dismissError();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [error, dismissError]);

  // Reset chat & mobile info drawers when returning to lobby
  useEffect(() => {
    if (isLobby || !gameState) {
      setShowChat(false);
      setShowMobileInfo(false);
    }
  }, [isLobby, gameState]);

  useEffect(() => {
    if (!copiedCode) return;
    const timer = window.setTimeout(() => setCopiedCode(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedCode]);

  const handleCopyHeaderCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = roomCode;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopiedCode(true);
      } catch {
        // ignore
      }
    }
  };

  const viewerPlayerId =
    gameMode === "hotseat"
      ? activeHumanPlayerId ?? localPlayerId ?? ""
      : localPlayerId ?? "";

  useSoundEffects(gameState, viewerPlayerId);

  // Clear local selection state when phase/turn/status/viewer changes
  useEffect(() => {
    setPlacementMode(null);
    setPendingRobber(null);
    setDevCardModal(null);
    if (!gameState || gameState.phase !== "action") {
      setPendingDevCard((prev) => (prev === "knight" && gameState?.phase === "roll" ? prev : null));
    }
  }, [gameState?.phase, gameState?.status, gameState?.currentPlayerId, viewerPlayerId]);

  // Auto-clear road_building mode once freeRoadsRemaining drops to 0
  useEffect(() => {
    if (
      pendingDevCard === "road_building" &&
      gameState &&
      gameState.freeRoadsRemaining === 0
    ) {
      setPendingDevCard(null);
    }
  }, [pendingDevCard, gameState?.freeRoadsRemaining]);

  const handleStartGame = (config: LocalGameConfig) => {
    lastGameConfigRef.current = config;
    startLocalGame(config);
  };

  const handleRematch = () => {
    if (gameMode === "online") {
      if (onlineRole === "host") {
        startOnlineGame();
      }
      return;
    }
    if (lastGameConfigRef.current) {
      shufflePreviewBoard(lastGameConfigRef.current.settings?.expansionMode ?? "base");
      startLocalGame(lastGameConfigRef.current);
    } else {
      resetToLobby();
    }
  };

  const handleToggleSound = () => {
    const nextMuted = toggleMute();
    setSoundMuted(nextMuted);
  };

  // Sync mute state once sound hook initializes
  useEffect(() => {
    setSoundMuted(isMuted());
  }, [isMuted]);

  // ─────────────────────────────────────────────
  // BANNER COPY (must stay above conditional returns only if hook; compute inline below)
  // ─────────────────────────────────────────────
  const banner = useMemo(() => {
    if (!gameState) return null;
    if (gameState.status === "finished") {
      const winner = gameState.players.find((p) => p.id === gameState.winnerId);
      return {
        text: t("banner.gameFinished", { name: winner?.name ?? "" }),
        tone: "gold" as const,
        cancellable: false,
      };
    }

    if (pendingDevCard === "knight") {
      return { text: t("banner.pickKnightHex"), tone: "purple" as const, cancellable: true };
    }
    if (pendingDevCard === "road_building" || gameState.freeRoadsRemaining > 0) {
      return {
        text: t("banner.pickFreeRoad", { n: Math.max(1, gameState.freeRoadsRemaining) }),
        tone: "sky" as const,
        cancellable: false,
      };
    }
    if (placementMode) {
      return {
        text: t(`banner.pickPlacement.${placementMode}`),
        tone: "sky" as const,
        cancellable: true,
      };
    }

    if (gameState.phase === "discard") {
      if (gameState.pendingDiscarders.includes(viewerPlayerId)) {
        const me = gameState.players.find((p) => p.id === viewerPlayerId);
        const total = me ? getPlayerResourceCount(me) : 0;
        return {
          text: t("banner.yourDiscard", { n: Math.floor(total / 2) }),
          tone: "red" as const,
          cancellable: false,
        };
      }
      const names = gameState.pendingDiscarders
        .map((id) => gameState.players.find((p) => p.id === id)?.name)
        .filter(Boolean)
        .join(", ");
      return {
        text: t("banner.waitDiscard", { names }),
        tone: "red" as const,
        cancellable: false,
      };
    }

    if (gameState.phase === "special_building" && gameState.specialBuildPhaseActive) {
      const builderId = gameState.specialBuildOrder[gameState.specialBuildIndex];
      const builder = gameState.players.find((p) => p.id === builderId);
      if (builderId === viewerPlayerId) {
        return { text: t("banner.yourSpecialBuild"), tone: "amber" as const, cancellable: false };
      }
      if (builder?.isBot) {
        return {
          text: t("banner.botThinking", { name: builder.name }),
          tone: "indigo" as const,
          cancellable: false,
        };
      }
      return {
        text: t("banner.otherSpecialBuild", { name: builder?.name ?? "" }),
        tone: "slate" as const,
        cancellable: false,
      };
    }

    const current = gameState.players.find((p) => p.id === gameState.currentPlayerId);
    const isMyTurn = gameState.currentPlayerId === viewerPlayerId;

    if (isMyTurn) {
      switch (gameState.phase) {
        case "initial_settlement":
          return {
            text: t("banner.yourInitialSettlement", { round: gameState.initialPlacementRound }),
            tone: "emerald" as const,
            cancellable: false,
          };
        case "initial_road":
          return {
            text: t("banner.yourInitialRoad", { round: gameState.initialPlacementRound }),
            tone: "emerald" as const,
            cancellable: false,
          };
        case "roll":
          return { text: t("banner.yourRoll"), tone: "gold" as const, cancellable: false };
        case "move_robber":
          return { text: t("banner.yourMoveRobber"), tone: "red" as const, cancellable: false };
        case "action":
          return { text: t("banner.yourAction"), tone: "emerald" as const, cancellable: false };
        default:
          return null;
      }
    }

    if (current?.isBot || activeBotId) {
      const botObj =
        gameState.players.find((p) => p.id === activeBotId) ?? current;
      if (botObj) {
        return {
          text: t("banner.botThinking", { name: botObj.name }),
          tone: "indigo" as const,
          cancellable: false,
        };
      }
    }

    return {
      text: t("banner.otherTurn", {
        name: current?.name ?? "",
        phase: t(`phase.${gameState.phase}`),
      }),
      tone: "slate" as const,
      cancellable: false,
    };
  }, [gameState, viewerPlayerId, placementMode, pendingDevCard, activeBotId, t]);

  // ─────────────────────────────────────────────
  // LOBBY
  // ─────────────────────────────────────────────
  if (isLobby || !gameState) {
    return (
      <>
        {error && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] bg-red-600/95 border border-red-300/40 text-white px-5 py-2.5 rounded-full shadow-2xl text-sm font-bold flex items-center gap-2.5">
            <AlertCircle size={16} />
            <span>{error}</span>
            <button
              type="button"
              onClick={dismissError}
              className="text-white/80 hover:text-white"
              aria-label={t("common.close")}
            >
              <X size={15} />
            </button>
          </div>
        )}
        <LobbyView
          previewBoard={previewBoard}
          onShuffleBoard={shufflePreviewBoard}
          onStartGame={handleStartGame}
          onOpenRules={() => setShowRules(true)}
        />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </>
    );
  }

  // ─────────────────────────────────────────────
  // ACTIVE GAME HANDLERS
  // ─────────────────────────────────────────────
  const sendAction = (action: GameAction) => {
    const actorId = viewerPlayerId || gameState.currentPlayerId;
    return dispatchAction(actorId, action);
  };

  const handleVertexClick = (id: number) => {
    if (pendingDevCard === "knight") return;
    if (gameState.phase === "move_robber" || gameState.phase === "discard") return;

    const vertex = gameState.vertices.find((v) => v.id === id);

    if (gameState.phase === "initial_settlement") {
      sendAction({ type: "PLACE_INITIAL_SETTLEMENT", vertexId: id });
      return;
    }

    if (placementMode === "settlement" || (!placementMode && !vertex?.building)) {
      const res = sendAction({ type: "BUILD_SETTLEMENT", vertexId: id });
      if (res.valid) setPlacementMode(null);
    } else if (
      placementMode === "city" ||
      (!placementMode && vertex?.building?.type === "settlement")
    ) {
      const res = sendAction({ type: "BUILD_CITY", vertexId: id });
      if (res.valid) setPlacementMode(null);
    }
  };

  const handleEdgeClick = (id: number) => {
    if (pendingDevCard === "knight") return;
    if (gameState.phase === "move_robber" || gameState.phase === "discard") return;

    if (gameState.phase === "initial_road") {
      sendAction({ type: "PLACE_INITIAL_ROAD", edgeId: id });
      return;
    }

    if (pendingDevCard === "road_building" || gameState.freeRoadsRemaining > 0) {
      sendAction({ type: "BUILD_ROAD", edgeId: id });
      return;
    }

    if (placementMode === "road" || !placementMode) {
      const res = sendAction({ type: "BUILD_ROAD", edgeId: id });
      if (res.valid) setPlacementMode(null);
    }
  };

  const executeRobberAction = (
    hexId: number,
    mode: "move_robber" | "knight",
    stealFromPlayerId?: string
  ) => {
    const res =
      mode === "knight"
        ? sendAction({ type: "PLAY_KNIGHT", hexId, stealFromPlayerId })
        : sendAction({ type: "MOVE_ROBBER", hexId, stealFromPlayerId });
    if (res.valid && mode === "knight") {
      setPendingDevCard(null);
    }
  };

  const handleHexClick = (id: number) => {
    const mode: "move_robber" | "knight" | null =
      pendingDevCard === "knight"
        ? "knight"
        : gameState.phase === "move_robber"
        ? "move_robber"
        : null;
    if (!mode) return;

    const targetHex = gameState.hexes.find((h) => h.id === id);
    if (!targetHex || targetHex.hasRobber) return;

    // Engine requires stealFromPlayerId whenever ANY opponent borders the hex (even 0 cards!)
    const uniqueOpponents = Array.from(
      new Set(
        gameState.vertices
          .filter(
            (v) =>
              v.adjacentHexIds.includes(id) &&
              v.building &&
              v.building.playerId !== viewerPlayerId
          )
          .map((v) => v.building!.playerId)
      )
    );

    if (uniqueOpponents.length === 0) {
      executeRobberAction(id, mode, undefined);
    } else if (uniqueOpponents.length === 1) {
      executeRobberAction(id, mode, uniqueOpponents[0]);
    } else {
      setPendingRobber({
        hexId: id,
        mode,
        candidatePlayerIds: uniqueOpponents,
      });
    }
  };

  const handleDevCardConfirm = (action: GameAction) => {
    setDevCardModal(null);
    if (action.type === "PLAY_KNIGHT") {
      setPendingDevCard("knight");
    } else if (action.type === "PLAY_ROAD_BUILDING") {
      const res = sendAction(action);
      if (res.valid) {
        setPendingDevCard("road_building");
      }
    } else {
      sendAction(action);
    }
  };

  const handleDiscard = (cards: ResourceInput) => {
    sendAction({ type: "DISCARD_CARDS", cards });
  };

  const handleLeaveConfirmed = () => {
    setShowLeaveConfirm(false);
    setShowChat(false);
    if (gameMode === "online") {
      leaveOnlineRoom();
    } else {
      resetToLobby();
    }
  };

  const handleLobbyClick = () => {
    if (gameState.status === "finished") {
      handleLeaveConfirmed();
    } else {
      setShowLeaveConfirm(true);
    }
  };

  const viewerPlayerObj = gameState.players.find((p) => p.id === viewerPlayerId);
  const activeActorId =
    gameState.phase === "special_building" && gameState.specialBuildPhaseActive
      ? gameState.specialBuildOrder[gameState.specialBuildIndex]
      : gameState.currentPlayerId;
  const activeActorObj = gameState.players.find((p) => p.id === activeActorId);

  const canEndTurn =
    gameState.currentPlayerId === viewerPlayerId &&
    gameState.phase === "action";
  const canPassSpecial =
    gameState.phase === "special_building" &&
    gameState.specialBuildPhaseActive &&
    gameState.specialBuildOrder[gameState.specialBuildIndex] === viewerPlayerId;

  const bannerToneClasses: Record<
    "gold" | "emerald" | "red" | "amber" | "sky" | "purple" | "indigo" | "slate",
    string
  > = {
    gold: "bg-amber-500/18 border-amber-300/45 text-amber-100",
    emerald: "bg-emerald-500/16 border-emerald-400/40 text-emerald-100",
    red: "bg-red-500/18 border-red-400/45 text-red-100",
    amber: "bg-amber-500/16 border-amber-400/45 text-amber-100",
    sky: "bg-sky-500/18 border-sky-400/45 text-sky-100",
    purple: "bg-purple-500/18 border-purple-400/45 text-purple-100",
    indigo: "bg-indigo-500/18 border-indigo-400/40 text-indigo-100",
    slate: "bg-slate-800/70 border-white/15 text-amber-100/80",
  };

  return (
    <div className="h-screen h-dvh-screen w-screen overflow-hidden relative flex flex-col px-1.5 sm:px-2 gap-1.5 sm:gap-2 pt-[max(0.375rem,env(safe-area-inset-top))] pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <div className="ocean-bg" />
      <div className="ocean-wave opacity-45" style={{ animationDelay: "-2s" }} />
      <div className="ocean-wave opacity-25" style={{ animationDelay: "-10s" }} />

      {/* Error Toast */}
      {error && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] bg-red-600/95 border border-red-300/40 text-white px-5 py-2 rounded-full shadow-2xl text-xs sm:text-sm font-bold flex items-center gap-2 max-w-[92vw]">
          <AlertCircle size={15} className="flex-shrink-0" />
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={dismissError}
            className="text-white/80 hover:text-white flex-shrink-0"
            aria-label={t("common.close")}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Online Notice Toast */}
      {onlineNotice && (
        <div className="fixed top-[62px] left-1/2 -translate-x-1/2 z-[119] bg-slate-950/95 border border-amber-300/45 text-amber-100 px-4 py-2 rounded-full shadow-2xl text-xs sm:text-sm font-bold flex items-center gap-2 max-w-[92vw]">
          <Info size={15} className="text-amber-300 flex-shrink-0" />
          <span className="truncate">
            {localizeOnlineMessage(onlineNotice, lang, t)}
          </span>
          <button
            type="button"
            onClick={clearOnlineNotice}
            className="text-amber-200/70 hover:text-amber-50 flex-shrink-0"
            aria-label={t("common.close")}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Hotseat Device-Pass Curtain */}
      {gameMode === "hotseat" &&
        awaitingDevicePass &&
        viewerPlayerObj &&
        gameState.status !== "finished" && (
          <HotseatCurtain player={viewerPlayerObj} onConfirm={confirmHotseatSwitch} />
        )}

      {/* Victory Celebration Modal */}
      {gameState.status === "finished" && gameState.winnerId && (
        <VictoryModal
          state={gameState}
          onNewGame={handleRematch}
          onBackToLobby={handleLeaveConfirmed}
          isOnline={gameMode === "online"}
          isHost={onlineRole === "host"}
        />
      )}

      {/* Discard Modal */}
      {gameState.phase === "discard" &&
        gameState.pendingDiscarders.includes(viewerPlayerId) &&
        !awaitingDevicePass && (
          <DiscardModal
            key={`${viewerPlayerId}-${gameState.pendingDiscarders.join(",")}`}
            state={gameState}
            myPlayerId={viewerPlayerId}
            onDiscard={handleDiscard}
          />
        )}

      {/* Robber Victim Picker Modal */}
      {pendingRobber && (
        <RobberVictimModal
          state={gameState}
          candidatePlayerIds={pendingRobber.candidatePlayerIds}
          onSelect={(victimId) => {
            const { hexId, mode } = pendingRobber;
            setPendingRobber(null);
            executeRobberAction(hexId, mode, victimId);
          }}
          onCancel={() => setPendingRobber(null)}
        />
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

      {/* Rules Reference Modal */}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {/* Leave Confirm Modal */}
      {showLeaveConfirm && (
        <ConfirmModal
          title={
            gameMode === "online"
              ? t("confirm.leaveOnlineTitle")
              : t("confirm.leaveTitle")
          }
          body={
            gameMode === "online"
              ? t("confirm.leaveOnlineBody")
              : t("confirm.leaveBody")
          }
          confirmLabel={
            gameMode === "online"
              ? t("confirm.leaveOnlineOk")
              : t("confirm.leaveOk")
          }
          cancelLabel={t("common.cancel")}
          onConfirm={handleLeaveConfirmed}
          onCancel={() => setShowLeaveConfirm(false)}
        />
      )}

      {gameMode === "online" && (
        <OnlineChatPanel isOpen={showChat} onClose={() => setShowChat(false)} />
      )}

      {/* Mobile Slide-Over Info Drawer (Players / Bank / Log / Online Room Code) */}
      <MobileInfoDrawer
        isOpen={showMobileInfo}
        onClose={() => setShowMobileInfo(false)}
        state={gameState}
        myPlayerId={viewerPlayerId}
        activeBotId={activeBotId}
        gameMode={gameMode}
        roomCode={roomCode}
        connectionStatus={connectionStatus}
        onDispatch={sendAction}
      />

      <ResourceAnimator state={gameState} />

      {/* ─── ZONE 1: Top Header + Contextual Action Banner + Mobile Player Strip ─── */}
      <header className="flex-shrink-0 flex flex-col gap-1 sm:gap-1.5 z-20">
        <div className="glass-dark rounded-2xl px-2 sm:px-3 py-1 sm:py-1.5 flex items-center justify-between gap-1 sm:gap-2">
          {/* Left: Brand, Lobby & Turn Pill on mobile */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={handleLobbyClick}
              className="inline-flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1.5 sm:py-1 rounded-xl bg-white/5 hover:bg-white/12 border border-amber-200/15 text-xs font-bold text-amber-100/80 hover:text-amber-50 transition-colors flex-shrink-0"
              aria-label={t("common.lobby")}
              title={t("common.lobby")}
            >
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">{t("common.lobby")}</span>
            </button>
            <div className="h-5 w-px bg-amber-200/15 hidden sm:block" />
            <div className="hidden sm:flex items-center gap-1.5 min-w-0">
              <Compass size={17} className="text-amber-300 flex-shrink-0" />
              <span
                className={`font-outfit font-black text-base text-amber-50 tracking-tight truncate ${
                  gameMode === "online" ? "hidden xl:inline" : "hidden md:inline"
                }`}
              >
                {t("app.title")}
              </span>
            </div>
            {/* Mobile compact turn pill right next to back button */}
            {activeActorObj && (
              <div className="sm:hidden inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/65 border border-amber-200/20 text-[11px] font-bold text-amber-50 max-w-[104px] min-w-0">
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0 border border-white/40"
                  style={{ backgroundColor: activeActorObj.color }}
                />
                <span className="truncate">{activeActorObj.name}</span>
                {activeActorObj.isBot && (
                  <Bot size={11} className="text-indigo-300 flex-shrink-0" />
                )}
              </div>
            )}
          </div>

          {/* Center (sm+): Turn badge + VP target */}
          <div className="hidden sm:flex items-center gap-2 min-w-0">
            {activeActorObj && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/65 border border-amber-200/20 text-xs font-bold text-amber-50 max-w-[155px] xl:max-w-[190px]">
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0 border border-white/40"
                  style={{ backgroundColor: activeActorObj.color }}
                />
                <span className="truncate">{activeActorObj.name}</span>
                {activeActorObj.isBot && (
                  <Bot size={12} className="text-indigo-300 flex-shrink-0" />
                )}
              </div>
            )}
            <span
              className={`${
                gameMode === "online" ? "hidden xl:inline-flex" : "hidden lg:inline-flex"
              } items-center gap-1 px-2 py-1 rounded-full bg-amber-500/12 border border-amber-300/25 text-[11px] font-bold text-amber-200 whitespace-nowrap`}
            >
              <Trophy size={11} />
              {t("common.vpTarget", { n: gameState.settings.victoryPoints })}
            </span>
          </div>

          {/* Right: Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
            {/* Mobile Info Drawer button (Players / Bank / Log / Online Room Code) */}
            <button
              type="button"
              onClick={() => setShowMobileInfo(true)}
              className="md:hidden p-1.5 rounded-xl bg-white/5 hover:bg-white/12 border border-amber-200/15 text-amber-100/80 hover:text-amber-50 transition-colors"
              title={t("hud.infoDrawer")}
              aria-label={t("hud.infoDrawer")}
            >
              <Users size={14} />
            </button>

            {gameMode === "online" && roomCode && (
              <>
                <button
                  type="button"
                  onClick={handleCopyHeaderCode}
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-950/70 hover:bg-slate-900 border border-amber-300/25 text-[10px] sm:text-[11px] font-mono font-black tracking-wider text-amber-200 transition-colors whitespace-nowrap"
                  title={t("lobby.online.copyCode")}
                >
                  {copiedCode ? (
                    <Check size={11} className="text-emerald-300" />
                  ) : (
                    <Copy size={11} className="text-amber-300/75" />
                  )}
                  <span>{roomCode}</span>
                </button>
                <span
                  className={`inline-flex items-center gap-1 p-1.5 sm:px-2 sm:py-1 rounded-xl border text-[10px] font-bold whitespace-nowrap ${
                    connectionStatus === "connected"
                      ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-300"
                      : connectionStatus === "connecting" ||
                        connectionStatus === "reconnecting"
                      ? "bg-amber-500/15 border-amber-400/30 text-amber-200"
                      : "bg-red-500/15 border-red-400/30 text-red-300"
                  }`}
                  title={t(`lobby.online.status.${connectionStatus}`)}
                >
                  {connectionStatus === "connected" ? (
                    <Wifi size={12} />
                  ) : connectionStatus === "connecting" ||
                    connectionStatus === "reconnecting" ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <WifiOff size={12} />
                  )}
                  <span className="hidden lg:inline">
                    {t(`lobby.online.status.${connectionStatus}`)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowChat((v) => !v)}
                  className={`relative p-1.5 rounded-xl border transition-colors ${
                    showChat
                      ? "bg-amber-400/20 border-amber-300/50 text-amber-200"
                      : "bg-white/5 hover:bg-white/12 border-amber-200/15 text-amber-100/75 hover:text-amber-50"
                  }`}
                  title={t("chat.open")}
                  aria-label={t("chat.open")}
                >
                  <MessageSquare size={14} className="sm:w-[15px] sm:h-[15px]" />
                  {unreadChatCount > 0 && !showChat && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                      {unreadChatCount > 9 ? "9+" : unreadChatCount}
                    </span>
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleToggleSound}
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/12 border border-amber-200/15 text-amber-100/75 hover:text-amber-50 transition-colors"
              title={soundMuted ? t("common.soundOff") : t("common.soundOn")}
              aria-label={soundMuted ? t("common.soundOff") : t("common.soundOn")}
            >
              {soundMuted ? (
                <VolumeX size={14} className="sm:w-[15px] sm:h-[15px]" />
              ) : (
                <Volume2 size={14} className="sm:w-[15px] sm:h-[15px]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/12 border border-amber-200/15 text-amber-100/75 hover:text-amber-50 transition-colors"
              title={t("common.rules")}
              aria-label={t("common.rules")}
            >
              <HelpCircle size={14} className="sm:w-[15px] sm:h-[15px]" />
            </button>
            <LangToggle />
          </div>
        </div>

        {/* Contextual Action Banner */}
        {banner && (
          <div
            className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-xl border text-center text-[11px] sm:text-[13px] font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-colors ${bannerToneClasses[banner.tone]}`}
          >
            <span className="truncate">{banner.text}</span>
            {banner.cancellable && (
              <button
                type="button"
                onClick={() => {
                  setPlacementMode(null);
                  setPendingDevCard(null);
                }}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-black/25 hover:bg-black/40 text-[10px] uppercase tracking-wider font-black flex-shrink-0"
              >
                <X size={11} />
                {t("common.cancel")}
              </button>
            )}
          </div>
        )}

        {/* Mobile Compact Player Chip Strip (tap any chip to open Players/Bank/Log drawer) */}
        <MobilePlayerStrip
          state={gameState}
          myPlayerId={viewerPlayerId}
          activeBotId={activeBotId}
          onOpenDrawer={() => setShowMobileInfo(true)}
        />
      </header>

      {/* ─── ZONE 2: Left Sidebar (desktop) + Center Board ─── */}
      <div className="flex-1 min-h-0 flex gap-2 overflow-hidden">
        {/* Left Sidebar (hidden on mobile, accessible via MobileInfoDrawer) */}
        <aside className="hidden md:flex w-[228px] lg:w-[252px] xl:w-[276px] flex-shrink-0 flex-col gap-2 min-h-0 overflow-hidden">
          <div className="flex-shrink-0">
            <PlayerScoreboard
              state={gameState}
              myPlayerId={viewerPlayerId}
              activeBotId={activeBotId}
            />
          </div>
          <div className="flex-shrink-0">
            <BankDisplay state={gameState} />
          </div>
          <GameLog log={gameState.log} players={gameState.players} />

          {/* Subtle dev-only debug toggle (disabled in online mode) */}
          {import.meta.env.DEV && gameMode !== "online" && (
            <div className="flex-shrink-0">
              {showDebug && (
                <div className="mb-1.5">
                  <DebugControls state={gameState} onDispatch={sendAction} />
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowDebug((v) => !v)}
                className="w-full flex items-center justify-center gap-1 py-1 rounded-lg text-[9px] uppercase tracking-widest font-bold text-amber-100/25 hover:text-amber-100/70 hover:bg-white/5 transition-colors"
              >
                <Wrench size={10} />
                {t("debug.toggle")}
              </button>
            </div>
          )}
        </aside>

        {/* Center Full-Height Board */}
        <main className="flex-1 min-w-0 min-h-0 relative flex items-center justify-center">
          <HexBoard
            gameState={gameState}
            myPlayerId={viewerPlayerId}
            knightMode={pendingDevCard === "knight"}
            onVertexClick={handleVertexClick}
            onEdgeClick={handleEdgeClick}
            onHexClick={handleHexClick}
          />
        </main>
      </div>

      {/* ─── ZONE 3: Bottom Command Bar (2 compact rows on mobile, 1 row on md+) ─── */}
      <footer className="flex-shrink-0 glass-dark rounded-2xl px-2 xl:px-3 py-1.5 xl:py-2 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 xl:gap-2 z-20">
        {/* Mobile Row 1 / Desktop Left+Middle: Resource Hand + Dev Cards */}
        <div className="flex items-center gap-1.5 xl:gap-2 w-full md:w-auto min-w-0 md:order-1">
          {/* Desktop Trade button stays left of Resource Hand */}
          <div className="hidden md:flex items-center gap-1.5 xl:gap-2 flex-shrink-0">
            <TradePanel
              state={gameState}
              myPlayerId={viewerPlayerId}
              onDispatch={sendAction}
            />
            <div className="h-8 w-px bg-amber-200/15" />
          </div>

          <ResourceHand state={gameState} myPlayerId={viewerPlayerId} />

          <div className="flex items-center gap-1.5 xl:gap-2 flex-shrink-0 md:min-w-0">
            <div className="h-8 w-px bg-amber-200/15 hidden xl:block" />
            <DevCardHand
              state={gameState}
              myPlayerId={viewerPlayerId}
              onPlayDevCard={(type) => setDevCardModal(type)}
            />
          </div>
        </div>

        {/* Mobile Row 2 / Desktop Right: Trade (mobile) + Build Menu + Dice + End Turn / Pass */}
        <div className="flex items-center justify-between md:justify-end gap-1 md:gap-1.5 xl:gap-2 w-full md:w-auto flex-shrink-0 md:order-2">
          {/* Mobile Trade button sits in Row 2 */}
          <div className="md:hidden flex-shrink-0">
            <TradePanel
              state={gameState}
              myPlayerId={viewerPlayerId}
              onDispatch={sendAction}
            />
          </div>

          <div className="h-8 w-px bg-amber-200/15 hidden md:block" />
          <BuildMenu
            state={gameState}
            myPlayerId={viewerPlayerId}
            onDispatch={sendAction}
            onSetPlacementMode={setPlacementMode}
            placementMode={placementMode}
          />
          <div className="h-8 w-px bg-amber-200/15 hidden md:block" />
          <DiceDisplay
            state={gameState}
            myPlayerId={viewerPlayerId}
            onRoll={() => sendAction({ type: "ROLL_DICE" })}
          />
          {canEndTurn && (
            <button
              type="button"
              onClick={() => sendAction({ type: "END_TURN" })}
              title={t("build.endTurn")}
              className="px-2 md:px-2.5 xl:px-3.5 py-2 xl:py-2.5 min-h-[42px] md:min-h-0 rounded-xl md:rounded-2xl bg-red-600/90 hover:bg-red-500 text-white font-outfit font-black text-[11px] xl:text-xs uppercase tracking-wider border border-red-400/40 shadow-lg shadow-red-950/50 transition-all whitespace-nowrap flex-shrink-0"
            >
              <span className="md:hidden">{t("build.endTurnShort")}</span>
              <span className="hidden md:inline">{t("build.endTurn")}</span>
            </button>
          )}
          {canPassSpecial && (
            <button
              type="button"
              onClick={() => sendAction({ type: "PASS_SPECIAL_BUILD" })}
              title={t("build.passSpecial")}
              className="px-2 md:px-2.5 xl:px-3.5 py-2 xl:py-2.5 min-h-[42px] md:min-h-0 rounded-xl md:rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-outfit font-black text-[11px] xl:text-xs uppercase tracking-wider border border-amber-200/50 shadow-lg transition-all whitespace-nowrap flex-shrink-0"
            >
              <span className="md:hidden">{t("build.passSpecialShort")}</span>
              <span className="hidden md:inline">{t("build.passSpecial")}</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

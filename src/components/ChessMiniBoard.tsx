import React, { useMemo } from 'react';
import { Chessboard } from 'react-chessboard';
import type { SquareRenderer } from 'react-chessboard';

interface ChessMiniBoardProps {
  id: string;
  fen: string;
  orientation: 'white' | 'black';
  fromSquare?: string;
  toSquare?: string;
  showBrilliantBadge?: boolean;
  showNotation?: boolean;
  interactive?: boolean;
}

export const ChessMiniBoard: React.FC<ChessMiniBoardProps> = ({
  id,
  fen,
  orientation,
  fromSquare,
  toSquare,
  showBrilliantBadge = true,
  showNotation = false,
}) => {
  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (fromSquare) {
      styles[fromSquare] = {
        backgroundColor: 'rgba(20, 184, 166, 0.34)',
      };
    }
    if (toSquare) {
      styles[toSquare] = {
        backgroundColor: 'rgba(45, 212, 191, 0.52)',
        boxShadow: 'inset 0 0 0 2px rgba(94, 234, 212, 0.75)',
      };
    }
    return styles;
  }, [fromSquare, toSquare]);

  const squareRenderer = useMemo<SquareRenderer>(() => {
    return ({ square, children }) => {
      const isBrilliantTarget = showBrilliantBadge && toSquare && square === toSquare;
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ...squareStyles[square],
          }}
        >
          {children}
          {isBrilliantTarget && (
            <span
              className="pointer-events-none absolute -top-1 -right-1 z-20 flex h-5 min-w-5 items-center justify-center rounded-full border border-teal-200/80 bg-teal-400 px-1 font-mono text-[10px] font-extrabold leading-none text-slate-950 shadow-lg shadow-teal-500/40"
              aria-label="Brilliant move"
            >
              !!
            </span>
          )}
        </div>
      );
    };
  }, [showBrilliantBadge, toSquare, squareStyles]);

  return (
    <div className="aspect-square w-full overflow-hidden rounded-xl border border-slate-700/70 bg-slate-900 shadow-inner">
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: false,
          showNotation,
          showAnimations: false,
          darkSquareStyle: { backgroundColor: '#2d3b4e' },
          lightSquareStyle: { backgroundColor: '#9fb0c7' },
          boardStyle: { borderRadius: '0.5rem' },
          squareStyles,
          squareRenderer,
        }}
      />
    </div>
  );
};

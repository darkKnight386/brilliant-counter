import React from 'react';

export const Footer: React.FC = () => {
  const stockfishLicenseUrl = `${import.meta.env.BASE_URL}stockfish/Copying.txt`;

  return (
    <footer className="mt-auto border-t border-slate-800/80 bg-slate-950/80 px-4 py-6 text-center text-xs text-slate-400">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-2">
        <p className="text-slate-300">
          Not affiliated with Chess.com. Counts are estimates and may differ from Chess.com Game
          Review.
        </p>
        <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-slate-500">
          <span>
            Engine powered by{' '}
            <a
              href="https://github.com/official-stockfish/Stockfish"
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-400 underline decoration-teal-500/40 underline-offset-2 hover:text-teal-300"
            >
              Stockfish
            </a>{' '}
            via{' '}
            <a
              href="https://github.com/nmrugg/stockfish.js"
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-400 underline decoration-teal-500/40 underline-offset-2 hover:text-teal-300"
            >
              stockfish.js
            </a>{' '}
            (
            <a
              href="https://www.gnu.org/licenses/gpl-3.0.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 underline underline-offset-2 hover:text-slate-200"
            >
              GPL-3.0
            </a>
            {' · '}
            <a
              href={stockfishLicenseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 underline underline-offset-2 hover:text-slate-200"
            >
              License text
            </a>
            )
          </span>
          <span>•</span>
          <span>
            Opening book from{' '}
            <a
              href="https://github.com/lichess-org/chess-openings"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 underline underline-offset-2 hover:text-slate-200"
            >
              lichess-org/chess-openings
            </a>
          </span>
        </p>
        <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-slate-400">
          <a
            href="https://github.com/darkKnight386/brilliant-counter"
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-400 underline decoration-teal-500/40 underline-offset-2 hover:text-teal-300"
          >
            Source Code (GitHub)
          </a>
          <span className="text-slate-600">•</span>
          <a
            href="https://github.com/darkKnight386/brilliant-counter/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 underline underline-offset-2 hover:text-slate-200"
          >
            AGPL-3.0 License
          </a>
          <span className="text-slate-600">•</span>
          <a
            href="https://github.com/darkKnight386/brilliant-counter/blob/main/THIRD_PARTY.md"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 underline underline-offset-2 hover:text-slate-200"
          >
            Third-Party Notices
          </a>
        </p>
      </div>
    </footer>
  );
};

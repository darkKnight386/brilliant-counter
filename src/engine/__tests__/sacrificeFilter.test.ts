import { describe, it, expect } from 'vitest';
import { findSacrificeCandidatesFromPgn, analyzePositionSacrifice } from '../sacrificeFilter';

describe('Step 1 sacrifice filter', () => {
  it('detects 5.Nxe5 in Legal trap as a sacrifice candidate (queen left hanging on d1)', () => {
    const pgn = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 *';
    const candidates = findSacrificeCandidatesFromPgn(pgn, 'w');

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      san: 'Nxe5',
      userColor: 'w',
      sacrificedPiece: 'q',
      sacrificedSquare: 'd1',
      capturedValue: 1,
      maxMaterialLost: 6, // Bxd1 (9) - Kxd1 (3) = 6
      netSacrifice: 5,
    });
  });

  it('rejects 4.Bxc6 in Ruy Lopez Exchange (equal trade)', () => {
    const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 *';
    const candidates = findSacrificeCandidatesFromPgn(pgn, 'w');
    expect(candidates).toHaveLength(0);
  });

  it('detects 1.e4 e5 2.Qh5 Nc6 3.Qxf7+ as a Step 1 candidate', () => {
    const pgn = '1. e4 e5 2. Qh5 Nc6 3. Qxf7+ *';
    const candidates = findSacrificeCandidatesFromPgn(pgn, 'w');

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      san: 'Qxf7+',
      sacrificedPiece: 'q',
      sacrificedSquare: 'f7',
      capturedValue: 1,
      maxMaterialLost: 9,
      netSacrifice: 8,
    });
  });

  it('rejects pawn-only sacrifices outside opening theory', () => {
    // Custom middlegame position where White pushes a pawn onto an attacked square (b4 attacked by a5 & c5)
    const fenBefore = '4k3/8/8/p1p5/8/8/1P6/4K3 w - - 0 20';
    const result = analyzePositionSacrifice({
      fenBefore,
      san: 'b4',
      ply: 39,
      moveNumber: 20,
      userColor: 'w',
    });
    expect(result).toBeNull();
  });

  it('rejects moves when only one legal move existed', () => {
    // White king on h1 in check from Qf2; White's only legal move is Rxf2? Wait: make Rxf2 lose rook (9 vs 5? no, make White only have Qxe1 losing Q!)
    // White: Ka1, Qb2. Black: Kb8, Qc1+, Rd1 (defending c1). Only legal move for White is Qxc1, losing Q (9) - Q? Wait: Qc1 is defended by Rd1 -> equal trade!
    // Better: White Ka1, Qa2; Black Kb8, Bb2+, Ra2? No: White Ka1, Rb2; Black Kb8, Bc3+, Rb8? No:
    // White: Kh1, Qb3. Black: Ka8, Nf2+, Rd8? No, Qb3 can't take f2.
    // White: Kh1, Qf1; Black: Ka8, Ng3+, Rd1 (blocking? no, Ng3+ is knight check, Rf1/Qf1...):
    // White: Kh1, Rg1, pawn g2/h2; Black: Ka8, Nf2# no, make Nh3+ while g2 is pinned by Bg7? Wait:
    // White: Kh1, Rh2, pawns g2, g3? Simple: White Kh1, Qb1, pawns g2, h2; Black Ka8, Ra1! Wait: Qb1xa1 isn't losing.
    // White: Kh1, Qc2, pawns g2, h2; Black Ka8, Bf5? No.
    // White: Kh1, Bf1, pawns g2, h2? Wait: White Ka1, Na3, pawns a2, b2; Black Kb8, Bb2+ -> Kb1 forced? No, if White has Ka1, Na3, pawns a2, b2; Black has Kb8, Nc2+ -> Kb1 forced? No.
    // White: Kh1, Rf1, pawns g2, h2; Black: Ka8, Qg1+ -> Rxg1 (Wait: if Qg1+ is defended by Bg4? No, if defended by Rh8? No, Rg1 takes Q=9! That's winning Q!).
    // What if a forced ONLY legal move drops a piece?!
    // White: Kh1, Qf3 (pinned? no), pawns g2, h2. Black: Ka8, Bh3!! No, if Bh3+?? Wait: Black plays ...Nh3+? Wait: White Kh1, Rd2, pawns g2, h2; Black Ka8, Bf3+?? No, pawn g2 takes.
    // Easiest: White Kh1, Bg2, pawns f2, h2; Black Ka8, Qh3+ (defended by Bc8? No, Rg8? Wait: Bg2 is pinned? If Qh3+ check on h-file... Wait: White Kh1, Rf1, pawns g2, h2; Black Ka8, Rh3+?? No, pawn g2 takes!
    // What if White: Kh1, Qe2, pawns g2, h2; Black: Ka8, Bf3+ (Wait: how is Bf3 check? Diagonal f3-g2-h1: g2 pawn is absent, White has Bh1? No, White Kh1, Qf2, pawn h2; Black Ka8, Bg2+ (defended by Re2? Wait: Re2 attacks g2!) -> Qxg2+?? Wait: that takes B=3 and loses Q=9 for R, net 6!).
    // Let's verify: White Kh1, Qf1, pawn g2, h2? No, empty g2. White: Kh1, Rf1, pawn h2, f2; Black: Ka8, Bg2+ (defended by Re2! Wait: Re2 puts Kh1 in check? No, e2-f2-g2-h2 has f2 pawn blocking!).
    // So White: Kh1, Qg1, pawns f2, h2; Black: Ka8, Bg2+ (defended by Re2, with f2 pawn blocking Re2 from h1? Wait: if f2 pawn is there, White can play Kxg2? No, Re2 defends g2!).
    // So White's legal moves when Black gives Bg2+ (defended by Re2): Kh1 cannot move (g1 occupied, g2 defended by Re2, h2 occupied). f2 pawn can't take g2. ONLY legal move is Qxg2 (wait: Qxg2 loses Q=9 for B=3, defended by Rxg2, net loss 6!!).
    const fenBefore = 'k7/8/8/8/8/8/4rPpP/6QK w - - 0 30';
    // Check: White has Qg1, Kh1, pawns f2, h2. Black has Ka8, Re2, Bg2.
    // White is in check from Bg2. Legal moves: ONLY Qxg2! (Kxg2 illegal b/c Re2; Kh1 trapped; f2/h2 can't move).
    const result = analyzePositionSacrifice({
      fenBefore,
      san: 'Qxg2',
      ply: 59,
      moveNumber: 30,
      userColor: 'w',
    });
    expect(result).toBeNull();
  });

  it('rejects already hanging unmoved pieces and already trapped moved pieces', () => {
    // Case A: White Ra1 is already attacked by Black Bg7 (undefended) and White plays h3 elsewhere
    const fenAlreadyHanging = '4k3/6b1/8/8/8/8/7P/R3K3 w - - 0 20';
    expect(
      analyzePositionSacrifice({
        fenBefore: fenAlreadyHanging,
        san: 'h3',
        ply: 39,
        moveNumber: 20,
        userColor: 'w',
      })
    ).toBeNull();

    // Case B: White Nh8 is trapped by Black Kg7, Rf8, and pawn h7, and White moves Ng6 (loses anyway)
    // Before move: Rf8 attacks h8 (undefended -> SEE=3). Nh8's only moves are Nf7 and Ng6, both losing.
    // Black Ke7 attacks f7? No, Ke7 attacks f7 and f6! Wait: Black pawn f7 is occupied! Put Black Bf8 or Kd7?
    // Wait: if Black is Kf6, pawn f7, pawn h7? No, if Black has Kg7, Rf8, pawns g6, e6:
    // White Nh8 legal moves: Nf7 (captured by Rxf7), Ng6 (captured by fxg6). Before move, Nh8 is attacked by Kg7 (Wait: Kg7 attacks h8 AND g6; Rf8 attacks f7 AND h8? No, Rook on f8 attacks h8!).
    // Even cleaner: White Nh8; Black Rf8, Kf6, pawns g6, e6. Rf8 attacks h8 (SEE before = 3), Nh8 legal squares are f7 (attacked by Kf6 & Rf8 -> SEE=3) and g6 (pawns? no, Black pawn h7! Black pawn f7? Put Black pawn h7? No, Black pawn f7 blocks? Wait: put Black pawns e7 and h6? If Black pawn on f7, Nh8 can't move to f7 unless capture; if Nf7 captured by Rxf7? No, pawn on f7 means Rxf7 can't! Put Black pawn on h6 -> g5? Put Black Bg7 + Kf6 + pawn f6?
    // Wait: White Nh8, Black Kf7, Rf8 -> Nh8 attacked by Rf8 (SEE=3). Legal squares for Nh8: Ng6 (attacked by Kf7 -> SEE=3), Nxf7?? (king can't be captured). So ONLY Ng6 exists (Wait: 1 legal move? No, White also has King e1 moves!).
    // Put White Ke1, Nh8; Black Kf7, Rf8, pawn h6 -> Nh8 legal squares: Nf7? (occupied by K? no, K is on f7 so illegal, put K on g7 -> Nf7 attacked by Kg7 AND Rf8, Ng6 attacked by Kg7 AND pawn h7? Put pawn f7? No, pawn on h6 attacks g5 not g6. Put pawn f7 -> Nf7 takes pawn? Wait: if Black pawn on f7, White Nxf7 loses N(3)-p(1)=2, and Ng6 is attacked by Kf7! Wait: Kf7 attacks g6, Rf8 attacks h8, so Nh8 attacked by Rf8 (SEE=3), Nf7 has Black pawn? Put Black pawn on h7 -> no, put Black Bg7 + Ke7 + Rf8 + pawn h7? Wait: Bg7 doesn't attack h8.
    // Simplest: White Ke1, Qa8; Black Kb8? No: White Ke1, Nh8; Black Rf8, Kg7, pawn e7.
    // Wait: Rf8 attacks h8 (SEE=3). Nh8 can go to Nf7 (attacked by Kg7 & Rf8 -> SEE=3) or Ng6 (attacked by Kg7 & pawn f7! Wait: put Black pawn f7 -> then Nf7 is Nxf7! Put Black pawn on h7 -> h7 attacks g6!).
    // Check: White Ke1, Nh8; Black Kg7, Rf8, pawn h7!
    // Before move: Rf8 attacks h8 (undefended -> SEE=3). White has many legal moves (Kd1, Ke2, Kf1, Kd2, Kf2, Nf7, Ng6).
    // Nh8's ONLY moves are Nf7 (attacked by Kg7 and Rf8 -> SEE=3) and Ng6 (attacked by Kg7 and h7 pawn -> SEE=3).
    // White has NO move that defends h8! So Nh8 was already trapped and lost anyway!
    const fenTrapped = '5r1N/6kp/8/8/8/8/8/4K3 w - - 0 25';
    expect(
      analyzePositionSacrifice({
        fenBefore: fenTrapped,
        san: 'Ng6',
        ply: 49,
        moveNumber: 25,
        userColor: 'w',
      })
    ).toBeNull();
  });

  it('allows counter-sacrifice when an attacked piece had a safe retreat square', () => {
    // White: Ke1, Be2, Ng5; Black: Ke8, pawn h6 attacks Ng5 (White could retreat Nf3 safely, instead plays Nxf7!)
    const fenBefore = 'r1bqk2r/pppp1pp1/2n4p/4p1N1/4P3/8/PPPPBPPP/RNBQK2R w KQkq - 0 6';
    const result = analyzePositionSacrifice({
      fenBefore,
      san: 'Nxf7',
      ply: 11,
      moveNumber: 6,
      userColor: 'w',
    });
    expect(result).not.toBeNull();
    expect(result?.sacrificedPiece).toBe('n');
    expect(result?.netSacrifice).toBe(2); // N(3) - p(1) = 2
  });

  it('rejects known opening theory from lichess-org/chess-openings (Halloween & Muzio Gambits)', () => {
    // Halloween Gambit: 4. Nxe5 is C47 in chess-openings
    const halloween = '1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. Nxe5 *';
    expect(findSacrificeCandidatesFromPgn(halloween, 'w')).toHaveLength(0);

    // Muzio Gambit: 5. O-O leaves Nf3 hanging to gxf3, C37 in chess-openings
    const muzio = '1. e4 e5 2. f4 exf4 3. Nf3 g5 4. Bc4 g4 5. O-O *';
    expect(findSacrificeCandidatesFromPgn(muzio, 'w')).toHaveLength(0);
  });

  it('only returns moves played by the target userColor', () => {
    // White plays Legal's trap 5.Nxe5, analyze from Black's perspective -> 0 candidates
    const pgn = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 *';
    expect(findSacrificeCandidatesFromPgn(pgn, 'b')).toHaveLength(0);
  });

  it('parses Chess.com PGN with clock annotations and detects Black sacrifice', () => {
    // Same Legal trap structure mirrored for Black (played by Black after 1.e3)
    const chessComPgn = `[Event "Live Chess"]
[Site "Chess.com"]
[White "Opponent"]
[Black "Hero"]
[Result "0-1"]
[TimeControl "180"]

1. e3 {[%clk 0:03:00]} e5 {[%clk 0:03:00]} 2. e4 {[%clk 0:02:58]} Nf6 {[%clk 0:02:59]} 3. d3 {[%clk 0:02:56]} Bc5 {[%clk 0:02:57]} 4. Bg5 {[%clk 0:02:55]} Nc6 {[%clk 0:02:56]} 5. g3 {[%clk 0:02:52]} Nxe4 {[%clk 0:02:54]} 0-1`;

    const candidates = findSacrificeCandidatesFromPgn(chessComPgn, 'b');
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      san: 'Nxe4',
      userColor: 'b',
      sacrificedPiece: 'q',
      sacrificedSquare: 'd8',
    });
  });

  it('rejects already-hanging unrelated pieces while escaping check, but allows fresh sacrifices', () => {
    // White king e1 in check from Re8; White bishop c4 is already hanging to d5 pawn.
    // Moving king Kf1 should NOT treat the pre-existing hanging Bc4 as a new sacrifice.
    const hangingBeforeCheck = '4r1k1/8/8/3p4/2B5/8/8/4K3 w - - 0 1';
    expect(
      analyzePositionSacrifice({
        fenBefore: hangingBeforeCheck,
        san: 'Kf1',
        ply: 21,
        moveNumber: 11,
        userColor: 'w',
      })
    ).toBeNull();

    // White king e1 in check from Re8; White interposes with undefended Rook on e3 (fresh sacrifice).
    const interposeSac = '4r1k1/8/8/8/8/R7/8/4K3 w - - 0 1';
    const cand = analyzePositionSacrifice({
      fenBefore: interposeSac,
      san: 'Re3',
      ply: 21,
      moveNumber: 11,
      userColor: 'w',
    });
    expect(cand).not.toBeNull();
    expect(cand?.sacrificedSquare).toBe('e3');
  });
});


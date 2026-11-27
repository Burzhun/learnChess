export default function Privacy() {
  return (
    <main className="landing">
      <h1>Privacy & use</h1>
      <h2>Your studies stay on your device</h2>
      <p>
        Chess Coach stores studies, preferences and analysis in your browser
        using IndexedDB. No account is needed. Clearing site data removes these
        local copies; export a study to keep a backup.
      </p>
      <h2>Optional accounts and friend games</h2>
      <p>
        Registration stores your public username and a salted scrypt password
        hash on the API server. Friends, invitations and confirmed game
        histories are stored there too, until the operator removes them. Choose
        a username you are comfortable sharing. There is no email collection,
        password recovery or self-service account deletion in this version.
      </p>
      <p>
        Account sessions use opaque HttpOnly, SameSite cookies with a seven-day
        expiry; only token hashes are stored in the database. Logout revokes the
        current session. Rate-limit counters use keyed IP fingerprints and
        expire with their windows. The API does not trust forwarded IP headers.
        Server operators can remove account records and associated game/friend
        data from backups and storage under their retention policy.
      </p>
      <p>
        Friend games share moves, player names, clocks, agreed helper settings
        and rematch offers with the opponent. Online moves are sent immediately.
        Allowed evaluations and local coaching stay in each player’s browser;
        the inviter sets helper permissions separately for each player. Local
        studies and Stockfish practice require no registration.
      </p>
      <h2>Optional AI</h2>
      <p>
        Only “Explain in more detail” sends the selected parent position, played
        move and coaching level to our API and its configured AI provider.
        Titles, comments and complete study trees are omitted. The API
        regenerates board facts, caches position-based results and stores
        anonymous usage counters to enforce limits.
      </p>
      <p>
        Anonymous session cookies are signed, HttpOnly and valid for one day. IP
        addresses are hashed with a daily prefix and server secret for abuse
        control. Cache entries are retained for up to thirty days, session
        counters for thirty-one days, and IP counters for one day; cleanup runs
        on API startup. Usage totals are retained for budget monitoring. Hosting
        infrastructure and the configured provider may have their own request
        retention policies.
      </p>
      <h2>Learning tool</h2>
      <p>
        Engine scores are approximate. Local coaching distinguishes board facts,
        illustrated continuations and general observations. AI prose may be
        incomplete. This tool provides chess education without a guarantee of
        correctness or availability.
      </p>
      <h2>Engine and attribution</h2>
      <p>
        The opening guide identifies positions locally from a small CC0 subset
        of{' '}
        <a href="https://github.com/lichess-org/chess-openings">
          Lichess opening names
        </a>
        . It sends no moves to an opening service.{' '}
        <a href="/openings/CC0-1.0.txt">Read the CC0 dedication</a>.
      </p>
      <p>
        Stockfish 19 lite is distributed under GPLv3.{' '}
        <a href="/engine/COPYING.txt">Read the license</a> or{' '}
        <a href="/engine/stockfish-source-with-network.tar.gz">
          download the corresponding source and neural network
        </a>
        . Stockfish.js is maintained by Nathan Rugg and contributors, based on
        the Stockfish team’s engine.
      </p>
      <p>
        React Flow attribution remains visible. The UI button follows
        shadcn/ui’s MIT-licensed component pattern. Other dependency licenses
        are documented in the repository’s notices.
      </p>
    </main>
  );
}

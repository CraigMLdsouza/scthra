CREATE TABLE IF NOT EXISTS profiles (
  player_id UUID PRIMARY KEY,
  display_name VARCHAR(24) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT profiles_display_name_nonempty CHECK (length(trim(display_name)) BETWEEN 2 AND 24)
);

CREATE TABLE IF NOT EXISTS daily_challenges (
  challenge_date DATE PRIMARY KEY,
  city_slug TEXT NOT NULL,
  city_name TEXT NOT NULL,
  country TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  target_high_c NUMERIC(5,1) NOT NULL CHECK (target_high_c BETWEEN -90 AND 65),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_scores (
  player_id UUID NOT NULL REFERENCES profiles(player_id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL,
  city_slug TEXT NOT NULL,
  guess_c NUMERIC(5,1) NOT NULL CHECK (guess_c BETWEEN -90 AND 65),
  actual_c NUMERIC(5,1) NOT NULL CHECK (actual_c BETWEEN -90 AND 65),
  points SMALLINT NOT NULL CHECK (points BETWEEN 0 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, challenge_date)
);
CREATE INDEX IF NOT EXISTS daily_scores_leaderboard_idx ON daily_scores (challenge_date, points DESC, created_at ASC);

CREATE TABLE IF NOT EXISTS saved_items (
  player_id UUID NOT NULL REFERENCES profiles(player_id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  source_url TEXT NOT NULL,
  domain VARCHAR(32) NOT NULL,
  accent VARCHAR(16),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, item_id),
  CONSTRAINT saved_items_title_length CHECK (length(title) BETWEEN 1 AND 500),
  CONSTRAINT saved_items_url_length CHECK (length(source_url) BETWEEN 8 AND 2048)
);
CREATE INDEX IF NOT EXISTS saved_items_player_saved_idx ON saved_items (player_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS user_preferences (
  player_id UUID PRIMARY KEY REFERENCES profiles(player_id) ON DELETE CASCADE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_game_scores (
  player_id UUID NOT NULL REFERENCES profiles(player_id) ON DELETE CASCADE,
  game_id VARCHAR(16) NOT NULL CHECK (game_id IN ('invention', 'cryptic', 'flag', 'open_book')),
  challenge_date DATE NOT NULL,
  guess TEXT NOT NULL,
  score SMALLINT NOT NULL CHECK (score BETWEEN 0 AND 1000),
  correct BOOLEAN NOT NULL,
  hints_used SMALLINT NOT NULL DEFAULT 0 CHECK (hints_used BETWEEN 0 AND 3),
  elapsed_seconds SMALLINT NOT NULL DEFAULT 0 CHECK (elapsed_seconds BETWEEN 0 AND 60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, game_id, challenge_date)
);
CREATE INDEX IF NOT EXISTS daily_game_scores_leaderboard_idx
  ON daily_game_scores (game_id, challenge_date, score DESC, elapsed_seconds ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS daily_game_sessions (
  player_id UUID NOT NULL REFERENCES profiles(player_id) ON DELETE CASCADE,
  game_id VARCHAR(16) NOT NULL CHECK (game_id = 'cryptic'),
  challenge_date DATE NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hints_used SMALLINT NOT NULL DEFAULT 0 CHECK (hints_used BETWEEN 0 AND 3),
  PRIMARY KEY (player_id, game_id, challenge_date)
);

 
CREATE TABLE IF NOT EXISTS country_flag_catalog (
  cca2 CHAR(2) PRIMARY KEY,
  common_name TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT 'Unknown',
  flag_url TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT country_flag_catalog_cca2_check CHECK (cca2 ~ '^[A-Z]{2}$')
);
CREATE INDEX IF NOT EXISTS country_flag_catalog_updated_idx
  ON country_flag_catalog (updated_at DESC);

CREATE TABLE IF NOT EXISTS daily_game_content (
  challenge_date DATE NOT NULL,
  game_id VARCHAR(16) NOT NULL CHECK (game_id IN ('flag', 'open_book', 'temperature')),
  status VARCHAR(12) NOT NULL CHECK (status IN ('pending', 'ready')),
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (challenge_date, game_id),
  CONSTRAINT daily_game_content_payload_state_check CHECK (
    (status = 'pending' AND payload IS NULL) OR
    (status = 'ready' AND payload IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS daily_game_content_ready_idx
  ON daily_game_content (game_id, challenge_date DESC)
  WHERE status = 'ready';

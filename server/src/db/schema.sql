-- KrikBuzz Live – PostgreSQL schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users
CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT UNIQUE NOT NULL,
  password    TEXT NOT NULL,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Matches
CREATE TABLE IF NOT EXISTS matches (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  team_home     TEXT NOT NULL,
  team_away     TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','completed')),
  current_innings INT NOT NULL DEFAULT 1,
  meta          JSONB DEFAULT '{}',
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Balls (every delivery)
CREATE TABLE IF NOT EXISTS balls (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      TEXT NOT NULL REFERENCES matches(id),
  seq           BIGINT NOT NULL,
  innings       INT NOT NULL,
  over_num      INT NOT NULL,
  ball_num      INT NOT NULL,
  batsman       TEXT NOT NULL,
  bowler        TEXT NOT NULL,
  runs          INT NOT NULL DEFAULT 0,
  extras        INT NOT NULL DEFAULT 0,
  extra_type    TEXT,                      -- wide, no-ball, bye, leg-bye
  is_wicket     BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_type   TEXT,
  commentary    TEXT,
  score_runs    INT NOT NULL DEFAULT 0,    -- cumulative score after this ball
  score_wickets INT NOT NULL DEFAULT 0,   -- cumulative wickets after this ball
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(match_id, seq)
);
CREATE INDEX IF NOT EXISTS balls_match_seq ON balls(match_id, seq);

-- Predictions
CREATE TABLE IF NOT EXISTS predictions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    TEXT NOT NULL REFERENCES matches(id),
  user_id     UUID NOT NULL REFERENCES users(id),
  innings     INT NOT NULL,
  over_num    INT NOT NULL,
  bucket      TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  locked      BOOLEAN NOT NULL DEFAULT FALSE,
  score       INT,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(match_id, user_id, innings, over_num)
);

-- Chat
CREATE TABLE IF NOT EXISTS chat_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    TEXT NOT NULL REFERENCES matches(id),
  user_id     UUID NOT NULL REFERENCES users(id),
  user_name   TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_match_time ON chat_messages(match_id, created_at DESC);

-- Push subscriptions (bonus)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  subscription JSONB NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

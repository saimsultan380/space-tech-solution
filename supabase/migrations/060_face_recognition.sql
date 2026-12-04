-- Face Recognition System
-- Store face descriptors for user authentication

-- Create table for face descriptors
CREATE TABLE IF NOT EXISTS user_face_data (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  face_descriptor FLOAT8[] NOT NULL, -- Array of 128 floating point numbers
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  device_info JSONB, -- Store device details when face was registered
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for faster lookups
CREATE INDEX idx_user_face_data_user_id ON user_face_data(user_id);
CREATE INDEX idx_user_face_data_active ON user_face_data(is_active) WHERE is_active = TRUE;

-- Create partial unique index to ensure only one active face per user
CREATE UNIQUE INDEX unique_active_face_per_user ON user_face_data(user_id) WHERE is_active = TRUE;

-- Face authentication log
CREATE TABLE IF NOT EXISTS face_auth_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  success BOOLEAN NOT NULL,
  confidence_score FLOAT8, -- Distance/similarity score
  attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address INET,
  user_agent TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_face_auth_logs_user_id ON face_auth_logs(user_id);
CREATE INDEX idx_face_auth_logs_attempt_at ON face_auth_logs(attempt_at DESC);

-- RLS Policies
ALTER TABLE user_face_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE face_auth_logs ENABLE ROW LEVEL SECURITY;

-- Users can view and manage their own face data
CREATE POLICY "Users can view own face data"
  ON user_face_data
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own face data"
  ON user_face_data
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own face data"
  ON user_face_data
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can delete own face data"
  ON user_face_data
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- Super admins can view all face data
CREATE POLICY "Super admins can view all face data"
  ON user_face_data
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'super_admin'
    )
  );

-- Users can view their own auth logs
CREATE POLICY "Users can view own auth logs"
  ON face_auth_logs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Super admins can view all auth logs
CREATE POLICY "Super admins can view all auth logs"
  ON face_auth_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'super_admin'
    )
  );

-- Function to update timestamp
CREATE OR REPLACE FUNCTION update_face_data_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_face_data_timestamp
  BEFORE UPDATE ON user_face_data
  FOR EACH ROW
  EXECUTE FUNCTION update_face_data_timestamp();

-- Comments
COMMENT ON TABLE user_face_data IS 'Stores face recognition descriptors for user authentication';
COMMENT ON TABLE face_auth_logs IS 'Logs all face authentication attempts for security auditing';
COMMENT ON COLUMN user_face_data.face_descriptor IS '128-dimensional face descriptor array from face-api.js';

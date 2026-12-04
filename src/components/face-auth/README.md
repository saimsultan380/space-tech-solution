# Face Authentication Components

## Components

### 1. FaceRegistration
Used in Settings page for users to register their face.

**Props:**
- `userId: string` - Current user's ID

**Features:**
- Camera access with preview
- Face detection and capture
- Registration status display
- Re-registration option
- Remove face data

**Usage:**
```tsx
import { FaceRegistration } from "@/components/face-auth/face-registration";

<FaceRegistration userId={user.id} />
```

---

### 2. FaceLogin
Standalone login page component.

**Props:** None

**Features:**
- Two-step process (email → face)
- Real-time face authentication
- Confidence score display
- Fallback to password login

**Usage:**
```tsx
import { FaceLogin } from "@/components/face-auth/face-login";

export default function FaceLoginPage() {
  return <FaceLogin />;
}
```

---

## Service Functions

### face-recognition.ts

**loadFaceModels()**
Loads AI models from /public/models/
```typescript
const loaded = await loadFaceModels();
// Returns: boolean
```

**detectFaceDescriptor(element)**
Detects face and extracts descriptor
```typescript
const descriptor = await detectFaceDescriptor(videoElement);
// Returns: Float32Array | null
```

**compareFaceDescriptors(desc1, desc2, threshold)**
Compares two face descriptors
```typescript
const isMatch = compareFaceDescriptors(desc1, desc2, 0.6);
// Returns: boolean
```

---

## Server Actions

### face-auth.ts

**registerUserFace(data)**
Register user's face
```typescript
await registerUserFace({
  userId: "uuid",
  faceDescriptor: Array.from(descriptor),
  deviceInfo: { userAgent, platform }
});
```

**authenticateWithFace(data)**
Authenticate user with face
```typescript
const result = await authenticateWithFace({
  email: "user@example.com",
  faceDescriptor: Array.from(descriptor),
  userAgent: navigator.userAgent
});
// Returns: { success, user?, error? }
```

**getUserFaceData(userId)**
Get user's face registration status
```typescript
const faceData = await getUserFaceData(userId);
// Returns: { id, registered_at, last_used_at, is_active } | null
```

**deleteFaceData(userId)**
Remove user's face authentication
```typescript
await deleteFaceData(userId);
```

**getFaceAuthLogs(userId, limit)**
Get authentication logs
```typescript
const logs = await getFaceAuthLogs(userId, 20);
// Returns: Array of auth attempts
```

---

## Implementation Example

### Add to Login Page

```tsx
"use client";

import { Button } from "@/components/ui/button";
import { Scan } from "@/components/ui/icons";
import Link from "next/link";

export function LoginForm() {
  return (
    <div className="space-y-4">
      {/* Regular email/password form */}
      <form>
        {/* ... existing fields ... */}
      </form>

      {/* Divider */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">
            Or continue with
          </span>
        </div>
      </div>

      {/* Face Login Button */}
      <Link href="/face-login">
        <Button variant="outline" className="w-full">
          <Scan className="mr-2 h-4 w-4" />
          Login with Face
        </Button>
      </Link>
    </div>
  );
}
```

---

## Security Best Practices

1. **Always use HTTPS** in production
2. **Validate user email** before face auth
3. **Log all attempts** for security audit
4. **Rate limit** face auth attempts
5. **Rotate descriptors** periodically (optional)

---

## Troubleshooting

### Models Not Loading
Check that `public/models/` contains all 10 files:
```bash
ls public/models/
# Should show:
# tiny_face_detector_model-*
# face_landmark_68_model-*
# face_recognition_model-*
# ssd_mobilenetv1_model-*
```

### Camera Not Working
- Ensure HTTPS (or localhost)
- Check browser permissions
- Try different browser

### Poor Recognition Accuracy
- Improve lighting
- Use same device for registration & login
- Adjust threshold (0.5-0.7 range)

---

## Configuration

### Threshold Adjustment
In `src/lib/actions/face-auth.ts`:
```typescript
const threshold = 0.6; // Lower = stricter
```

### Camera Settings
In components:
```typescript
const stream = await navigator.mediaDevices.getUserMedia({
  video: { 
    width: 640,
    height: 480,
    facingMode: "user" // or "environment" for back camera
  }
});
```

---

For more details, see:
- `/FACE_AUTH_QUICKSTART.md` - Quick setup
- Main documentation artifact - Complete guide

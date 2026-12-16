/** Only deliberately authored product messages may be shown verbatim. */
export class UserFacingError extends Error {}

const businessMessages: Record<string, string> = {
  "This person is already a member.":
    "This person already belongs to your organization.",
  "This invitation is no longer active.":
    "This invitation has expired or was revoked. Ask for a new invitation.",
  "This invitation has already been used or revoked.":
    "This invitation was already accepted or revoked. Ask your administrator for help.",
  "Invitation is unavailable, expired or belongs to a different email address.":
    "This invitation is unavailable. Sign in with the invited email address or ask for a new link.",
  "Sign in with a verified email to accept this invitation.":
    "Confirm your email, then sign in to accept this invitation.",
  "Sign in with a verified email before creating a workspace.":
    "Confirm your email before registering an organization.",
  "Sign in with a verified email before registering an organization.":
    "Confirm your email before registering your organization.",
  "This workspace is awaiting activation.":
    "Your organization is awaiting verification. Contact support if you need help.",
  "Only an owner can invite another administrator.":
    "Only the organization owner can invite another administrator.",
  "Organization administrator access is required.":
    "Ask an organization administrator to complete this action.",
  "Enter a valid email address.": "Enter a valid email address.",
  "Wait before resending this invitation.":
    "Wait a minute before sending this invitation again.",
  "Workspace email rate limit reached.":
    "Too many invitations have been sent. Wait before trying again, or copy the invitation link.",
  "A signed examination cannot be edited.":
    "Signed examinations cannot be edited. Start a follow-up examination to add new findings.",
  "Add a clinical assessment before signing.":
    "Add your clinical assessment before signing.",
  "Recording requires an authorized, unsigned examination.":
    "Confirm recording authorization and choose an unsigned examination before recording.",
  "Recordings require an authorized, unsigned examination.":
    "Confirm recording authorization and choose an unsigned examination before recording.",
  "This examination no longer accepts recordings.":
    "This examination no longer accepts recordings. Refresh to review its status.",
  "Completed recordings are preserved and cannot be discarded.":
    "A saved recording cannot be discarded from the uploads list.",
  "The complete audio file is not present in private storage. Retry the upload.":
    "The recording has not finished uploading. Keep this page open and retry the upload.",
  "Choose a valid heart examination site.": "Choose a heart examination site.",
  "Choose a valid lung examination site.": "Choose a lung examination site.",
  "Unsupported audio format.":
    "This audio format is not supported. Use a supported recording input.",
};
const authMessages: Record<string, string> = {
  invalid_credentials:
    "The email or password is incorrect. Check your details and try again.",
  email_not_confirmed:
    "Confirm your email before signing in. Check your inbox and spam folder.",
  user_already_exists:
    "An account with this email already exists. Sign in or reset your password.",
  weak_password:
    "Choose a longer, less common password with at least 12 characters.",
  same_password: "Choose a password different from your current password.",
  over_email_send_rate_limit:
    "Too many emails have been requested. Wait a few minutes before trying again.",
  over_request_rate_limit:
    "Too many attempts. Wait a few minutes before trying again.",
  otp_expired: "This link has expired or was already used. Request a new link.",
  bad_code_verifier:
    "Open the email link in the same browser where you requested it, or request a new link.",
  user_not_found: "Your session has ended. Sign in again to continue.",
  session_not_found: "Your session has ended. Sign in again to continue.",
  refresh_token_not_found: "Your session has ended. Sign in again to continue.",
};

export function errorMessage(
  failure: unknown,
  fallback = "Couldn’t complete this action. Try again.",
) {
  if (failure instanceof UserFacingError) return failure.message;
  if (!failure || typeof failure !== "object") return fallback;
  const code = "code" in failure ? String(failure.code) : "";
  const message =
    "message" in failure && typeof failure.message === "string"
      ? failure.message
      : "";
  if (authMessages[code]) return authMessages[code];
  if (businessMessages[message]) return businessMessages[message];
  if (code === "PGRST116" || code === "40001")
    return "This record changed or is no longer available. Refresh and review the latest version before saving.";
  if (code === "42501")
    return "You don’t have permission for this action. Ask your organization administrator for help.";
  if (code === "23505")
    return "An entry with these details already exists. Review the existing entry before trying again.";
  if (code === "23503")
    return "A related record is no longer available. Refresh the page and try again.";
  if (code === "23514" || code === "22023" || code === "22P02")
    return "Some details could not be saved. Check the form and try again.";
  const name = "name" in failure ? String(failure.name) : "";
  if (name === "NotAllowedError")
    return "Microphone access was blocked. Allow access in your browser settings and try again.";
  if (name === "NotFoundError")
    return "No microphone was found. Connect an input and try again.";
  if (name === "NotReadableError")
    return "The microphone is unavailable. Close other apps using it and try again.";
  if (
    /failed to fetch|fetch failed|networkerror|network request failed/i.test(
      message,
    )
  )
    return "Connection interrupted. Check your internet connection and try again.";
  return fallback;
}

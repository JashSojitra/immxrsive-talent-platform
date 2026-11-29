import { DEFAULT_ERROR_CALLBACK_PATH, githubStartHref } from "@/auth/github-start";

type GitHubSignInButtonProps = {
  callbackURL: string;
  configured: boolean;
  errorCallbackURL?: string;
};

// A plain same-origin link: no client fetch, so privacy blockers that block
// ".../sign-in/social" requests (Brave Shields) cannot stop sign-in from starting.
export function GitHubSignInButton({ callbackURL, configured, errorCallbackURL = DEFAULT_ERROR_CALLBACK_PATH }: GitHubSignInButtonProps) {
  return (
    <div>
      <a
        data-github-sign-in=""
        href={configured ? githubStartHref(callbackURL, errorCallbackURL) : undefined}
        role={configured ? undefined : "link"}
        aria-disabled={configured ? undefined : "true"}
        aria-describedby={!configured ? "github-configuration-note" : undefined}
      >
        <GitHubMark />
        <span>Continue with GitHub</span>
      </a>
    </div>
  );
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 .8a11.4 11.4 0 0 0-3.6 22.2c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.4-1.3-5.4-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.1 1.2a10.7 10.7 0 0 1 5.7 0C16.7 4.7 17.7 5 17.7 5c.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.4 5.7.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6A11.4 11.4 0 0 0 12 .8Z"
      />
    </svg>
  );
}

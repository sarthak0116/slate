export const EMAIL_CODE_LENGTH = 6;

export type EmailSignIn =
  | { step: "email"; address: string }
  | { step: "code"; address: string; code: string };

export type EmailSignInAction =
  | { type: "edit"; value: string }
  | { type: "sent"; address: string }
  | { type: "changeEmail" };

export const initialEmailSignIn: EmailSignIn = { step: "email", address: "" };

export function emailSignInReducer(state: EmailSignIn, action: EmailSignInAction): EmailSignIn {
  switch (action.type) {
    case "edit":
      return state.step === "email" ? { ...state, address: action.value } : { ...state, code: action.value };
    case "sent":
      return { step: "code", address: action.address, code: "" };
    case "changeEmail":
      return { step: "email", address: state.address };
  }
}

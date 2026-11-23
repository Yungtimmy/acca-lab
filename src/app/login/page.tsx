import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <div className="gate">
      <div className="gate-in">
        <div className="wm">
          <i>BA</i>Betting Algo
        </div>
        <div className="title-block">
          <h1>Private tool</h1>
          <p className="sub">Enter the password to continue</p>
        </div>
        <LoginForm />
        <p className="note">Not betting advice, and no result is guaranteed. 18+</p>
      </div>
    </div>
  );
}

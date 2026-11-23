import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <div className="gate">
      <div className="panel g">
        <div className="brand">
          <i>BA</i>Betting Algo
        </div>
        <p className="sub" style={{ margin: 0 }}>
          Private tool. Enter the password to continue
        </p>
        <LoginForm />
        <p className="note">Not betting advice, and no result is guaranteed. 18+</p>
      </div>
    </div>
  );
}

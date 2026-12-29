import { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { LogIn } from 'lucide-react';

const SignInPrompt = ({ title, children }: { title: string; children: ReactNode }) => {
    const location = useLocation();
    return (
        <div className="sleeve flex flex-col items-center px-5 py-14 text-center">
            <h2 className="text-xl font-black">{title}</h2>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">{children}</p>
            <Link to="/login" state={{ from: location }} className="btn btn-primary mt-6">
                <LogIn size={16} aria-hidden="true" /> Log in with Discord
            </Link>
        </div>
    );
};

export default SignInPrompt;

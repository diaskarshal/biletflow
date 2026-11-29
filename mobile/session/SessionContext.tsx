import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import type { ReactNode } from "react";
import { getCurrentUser, loginUser, logoutUser } from "../api/auth";
import type { LoginData, User } from "../api/auth";
import { ApiError, clearTokens, hasStoredTokens, setSessionExpiredHandler } from "../api/client";

type SessionStatus = "loading" | "signedOut" | "signedIn" | "unreachable";

type SessionValue = {
    status: SessionStatus;
    user: User | null;
    signIn: (data: LoginData) => Promise<void>;
    signOut: () => Promise<void>;
    updateUser: (user : User) => void;
    retry: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<SessionStatus>("loading");
    const [user, setUser] = useState<User | null>(null);

    const restoreSession = useCallback(async () => {
        setStatus("loading");

        if (!(await hasStoredTokens())) {
            setStatus("signedOut");
            return;
        }

        try {
            const current = await getCurrentUser();
            if (current.is_admin) {
                await clearTokens();
                setUser(null);
                setStatus("signedOut");
                return;
            }
            setUser(current);
            setStatus("signedIn");
        } catch (error) {
            const serverDown =
                error instanceof ApiError &&
                (error.code === "NETWORK_ERROR" || error.status >= 500);
            if (serverDown) {
                setStatus("unreachable");
            } else {
                setUser(null);
                setStatus("signedOut");
            }
        }
    }, []);

    useEffect(() => {
        setSessionExpiredHandler(() => {
            setUser(null);
            setStatus("signedOut");
        });
        restoreSession();
        return () => setSessionExpiredHandler(null);
    }, [restoreSession]);

    const signIn = useCallback(async (data: LoginData) => {
        const signedInUser = await loginUser(data);
        setUser(signedInUser);
        setStatus("signedIn");
    }, []);

    const signOut = useCallback(async () => {
        await logoutUser();
        setUser(null);
        setStatus("signedOut");
    }, []);

    const updateUser = useCallback((updatedUser: User) => {
        setUser(updatedUser);
    }, []);

    const value = useMemo(
        () => ({ status, user, signIn, signOut, updateUser, retry: restoreSession }),
        [status, user, signIn, signOut, updateUser,restoreSession]
    );

    return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
    const value = useContext(SessionContext);
    if (!value) {
        throw new Error("useSession must be used inside <SessionProvider>");
    }
    return value;
}

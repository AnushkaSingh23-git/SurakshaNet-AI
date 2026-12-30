import { useEffect, useState } from "react";
import { api } from "../lib/api";

// The list of police officers cases can be assigned to.
export function useOfficers() {
  const [officers, setOfficers] = useState([]);

  useEffect(() => {
    let active = true;
    api
      .get("/officers")
      .then(({ data }) => active && setOfficers(Array.isArray(data) ? data : []))
      .catch((err) => console.error(err));
    return () => {
      active = false;
    };
  }, []);

  return officers;
}

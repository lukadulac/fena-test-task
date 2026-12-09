import { Link } from "react-router";
import { buttonClasses } from "./Button";
import { SearchIcon } from "./Icons";
import { CenteredState } from "./States";

export function OrderNotFound() {
  return (
    <CenteredState
      icon={<SearchIcon size={24} />}
      iconClassName="bg-slate-100 text-slate-600"
      title="Order not found"
      message="It may belong to another customer."
      action={
        <Link to="/orders" className={buttonClasses("primary")}>
          Back to my orders
        </Link>
      }
    />
  );
}

import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { useMount } from "react-use";

import { renderWithProviders, screen } from "__support__/ui";
import type { Location } from "metabase/router";
import { Route, useLocation, useNavigate } from "metabase/router";
import { checkNotNull } from "metabase/utils/types";

import { useLocationSync } from "./use-location-sync";

interface SetupOpts {
  initialRoute: string;
  urlAfterRender?: string;
}

function TestDashboard({ urlAfterRender }: Pick<SetupOpts, "urlAfterRender">) {
  // The hook takes the legacy compat `Location`, which adds `query` and `action`
  // on top of what `useLocation` returns. It only reads `hash`, so the narrower
  // location stands in for the route prop the dashboard passes.
  const location = useLocation() as Location;
  const renderCount = useRef(0);
  renderCount.current += 1;

  // Stands in for the embed preview: it changes the URL of the iframe after a render, before the hook writes
  const navigate = useNavigate();
  useMount(() => {
    if (urlAfterRender) {
      navigate(urlAfterRender, { replace: true });
    }
  });

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshPeriod, setRefreshPeriod] = useState<number | null>(null);

  useLocationSync<boolean>({
    key: "fullscreen",
    value: isFullscreen,
    onChange: (value) => setIsFullscreen(value ?? false),
    location,
  });

  useLocationSync<number | null>({
    key: "refresh",
    value: refreshPeriod,
    onChange: setRefreshPeriod,
    location,
  });

  return (
    <div>
      <span data-testid="render-count">{renderCount.current}</span>
      <span data-testid="url">{`${location.pathname}${location.hash}`}</span>
      <span data-testid="fullscreen">{String(isFullscreen)}</span>
      <button onClick={() => setIsFullscreen(!isFullscreen)}>
        Toggle fullscreen
      </button>
    </div>
  );
}

const setup = ({ initialRoute, urlAfterRender }: SetupOpts) => {
  const { router } = renderWithProviders(
    <>
      <Route
        path="/dashboard/1"
        element={<TestDashboard urlAfterRender={urlAfterRender} />}
      />
      <Route path="/question" element={null} />
    </>,
    {
      withRouter: true,
      initialRoute,
    },
  );

  const getUrl = () => {
    const { pathname, hash } = checkNotNull(router).location;
    return `${pathname}${hash}`;
  };

  return { getUrl };
};

describe("useLocationSync", () => {
  it("settles instead of looping replaces when the url already matches", async () => {
    setup({ initialRoute: "/dashboard/1" });

    expect(await screen.findByTestId("url")).toHaveTextContent("/dashboard/1");
    expect(Number(screen.getByTestId("render-count").textContent)).toBeLessThan(
      10,
    );
  });

  it("settles when the hash carries a non-default value", async () => {
    setup({ initialRoute: "/dashboard/1#fullscreen=true" });

    expect(await screen.findByTestId("fullscreen")).toHaveTextContent("true");
    expect(screen.getByTestId("url")).toHaveTextContent(
      "/dashboard/1#fullscreen",
    );
    expect(Number(screen.getByTestId("render-count").textContent)).toBeLessThan(
      10,
    );
  });

  it("keeps a hash option that arrives after the render (metabase#61741)", async () => {
    const { getUrl } = setup({
      initialRoute: "/dashboard/1#bordered=true&titled=true",
      urlAfterRender: "/dashboard/1#theme=night&bordered=true&titled=true",
    });

    expect(await screen.findByTestId("fullscreen")).toHaveTextContent("false");
    expect(getUrl()).toBe("/dashboard/1#theme=night&bordered=true&titled=true");
  });

  it("keeps a hash option that arrives after the render when the hash has a synced option", async () => {
    const { getUrl } = setup({
      initialRoute: "/dashboard/1#fullscreen=true",
      urlAfterRender: "/dashboard/1#theme=night&fullscreen=true",
    });

    expect(await screen.findByTestId("fullscreen")).toHaveTextContent("true");
    expect(getUrl()).toBe("/dashboard/1#theme=night&fullscreen=true");
  });

  it("does not undo a move to another page", () => {
    const { getUrl } = setup({
      initialRoute: "/dashboard/1#bordered=true",
      urlAfterRender: "/question#?db=1&table=2",
    });

    expect(getUrl()).toBe("/question#?db=1&table=2");
  });

  it("writes the hash when a person turns fullscreen on and off", async () => {
    const { getUrl } = setup({ initialRoute: "/dashboard/1" });

    await userEvent.click(await screen.findByText("Toggle fullscreen"));
    expect(getUrl()).toBe("/dashboard/1#fullscreen");

    await userEvent.click(screen.getByText("Toggle fullscreen"));
    expect(getUrl()).toBe("/dashboard/1");
  });
});

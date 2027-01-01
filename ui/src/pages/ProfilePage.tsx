import { useEffect, useState } from "react";
import type { ModelOption, Profile } from "@open-swe/shared";
import { ApiError, fetchOptions, fetchProfile, updateProfile } from "../lib/api";

export function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([fetchProfile(), fetchOptions()])
      .then(([profileData, options]) => {
        if (active) {
          setProfile(profileData);
          setModels(options.models);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load profile");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error && !profile) {
    return <p role="alert">{error}</p>;
  }
  if (!profile) {
    return <p>Loading profile…</p>;
  }

  async function onSave(event: React.FormEvent) {
    event.preventDefault();
    if (!profile) {
      return;
    }
    setError(null);
    setSaved(false);
    try {
      const updated = await updateProfile({
        defaultModel: profile.defaultModel,
        reasoningEffort: profile.reasoningEffort,
        defaultRepo: profile.defaultRepo,
        createPrs: profile.createPrs,
        autoFixCi: profile.autoFixCi,
      });
      setProfile(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save profile");
    }
  }

  const selectedModel = models.find((model) => model.id === profile.defaultModel);

  return (
    <section>
      <h2>Profile</h2>
      {error ? <p role="alert">{error}</p> : null}
      {saved ? <p role="status">Saved.</p> : null}
      <form onSubmit={onSave} className="profile-form">
        <label>
          Default model
          <select
            value={profile.defaultModel}
            onChange={(event) =>
              setProfile({ ...profile, defaultModel: event.target.value })
            }
          >
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.label}
              </option>
            ))}
            {selectedModel ? null : <option value={profile.defaultModel}>{profile.defaultModel}</option>}
          </select>
        </label>
        <label>
          Reasoning effort
          <select
            value={profile.reasoningEffort}
            onChange={(event) =>
              setProfile({ ...profile, reasoningEffort: event.target.value })
            }
          >
            {(selectedModel?.efforts ?? ["low", "medium", "high"]).map((effort) => (
              <option key={effort} value={effort}>
                {effort}
              </option>
            ))}
          </select>
        </label>
        <label>
          Default repo
          <input
            type="text"
            placeholder="owner/repo"
            value={profile.defaultRepo ?? ""}
            onChange={(event) =>
              setProfile({ ...profile, defaultRepo: event.target.value || null })
            }
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={profile.createPrs}
            onChange={(event) => setProfile({ ...profile, createPrs: event.target.checked })}
          />
          Create pull requests
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={profile.autoFixCi}
            onChange={(event) => setProfile({ ...profile, autoFixCi: event.target.checked })}
          />
          Auto-fix CI failures
        </label>
        <button type="submit">Save</button>
      </form>
    </section>
  );
}

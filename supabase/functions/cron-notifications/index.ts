import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const apiBase = `${supabaseUrl}/rest/v1`;

    const headers = {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      "Content-Type": "application/json",
      ...corsHeaders,
    };

    // Find tasks due in 24 hours that are not done
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split("T")[0];

    const tasksResponse = await fetch(
      `${apiBase}/tasks?due_date=eq.${tomorrowStr}&status=neq.done&select=id,title,assignee_id,tenant_id`,
      { headers }
    );

    if (!tasksResponse.ok) {
      throw new Error(`Failed to fetch tasks: ${tasksResponse.statusText}`);
    }

    const tasks = await tasksResponse.json();
    const notifications = tasks.map((task: any) => ({
      tenant_id: task.tenant_id,
      user_id: task.assignee_id,
      type: "task.due_soon",
      message: `Task "${task.title}" is due tomorrow`,
      entity_type: "task",
      entity_id: task.id,
    }));

    // Insert notifications
    if (notifications.length > 0) {
      const insertResponse = await fetch(`${apiBase}/notifications`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify(notifications),
      });

      if (!insertResponse.ok) {
        throw new Error(`Failed to insert notifications: ${insertResponse.statusText}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        notifications_created: notifications.length,
        timestamp: new Date().toISOString(),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});

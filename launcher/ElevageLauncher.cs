using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

namespace ElevageLauncher
{
    static class Program
    {
        private const int Port = 5173;
        private const string Url = "http://localhost:5173/";

        [STAThread]
        static void Main(string[] args)
        {
            bool isStartup = false;
            foreach (string arg in args)
            {
                if (string.Equals(arg, "--startup", StringComparison.OrdinalIgnoreCase))
                {
                    isStartup = true;
                }
            }

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string scriptPath = Path.Combine(baseDir, "scripts", "serve-dist.mjs");
            string distIndex = Path.Combine(baseDir, "dist", "index.html");

            if (!File.Exists(scriptPath) || !File.Exists(distIndex))
            {
                if (!isStartup)
                {
                    MessageBox.Show(
                        "Fichiers introuvables (dist/index.html ou scripts/serve-dist.mjs).\nLance 'npm run build' dans " + baseDir,
                        "Élevage.opti",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
                return;
            }

            if (!IsPortOpen("127.0.0.1", Port, 250))
            {
                string nodeExe = ResolveNodePath();
                if (string.IsNullOrEmpty(nodeExe))
                {
                    if (!isStartup)
                    {
                        MessageBox.Show(
                            "Node.js est introuvable.",
                            "Élevage.opti",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error
                        );
                    }
                    return;
                }

                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + scriptPath + "\"",
                    WorkingDirectory = baseDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                Process.Start(psi);

                // Wait up to 3s for port 5173 to listen
                for (int i = 0; i < 30; i++)
                {
                    if (IsPortOpen("127.0.0.1", Port, 100)) break;
                    Thread.Sleep(100);
                }
            }

            if (!isStartup)
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = Url,
                    UseShellExecute = true
                });
            }
        }

        static string ResolveNodePath()
        {
            string localNode = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs", "nodejs", "node.exe"
            );
            if (File.Exists(localNode)) return localNode;

            string programFilesNode = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                "nodejs", "node.exe"
            );
            if (File.Exists(programFilesNode)) return programFilesNode;

            return "node";
        }

        static bool IsPortOpen(string host, int port, int timeoutMs)
        {
            try
            {
                using (TcpClient client = new TcpClient())
                {
                    IAsyncResult result = client.BeginConnect(host, port, null, null);
                    bool success = result.AsyncWaitHandle.WaitOne(timeoutMs);
                    if (!success) return false;
                    client.EndConnect(result);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }
    }
}
